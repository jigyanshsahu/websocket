import { and, asc, desc, eq, inArray, like } from "drizzle-orm";
import {
  enqueueDbWrite,
  getOrmDb,
  getRawSqliteDb,
  isSqliteFts5Supported,
} from "../db/client";
import {
  cacheMeta,
  connectionRequests,
  conversations,
  discoverContacts,
  messages,
  messageSearchTokens,
  outboxQueue,
} from "../db/schema";
import type {
  AppSettings,
  BlockedUser,
  Conversation,
  DiscoverContact,
  Message,
  OfflineMessageSearchHit,
  PendingConnectionRequest,
  UserProfile,
  UserSession,
} from "../types";
import type { OfflineQueueItem, OfflineSnapshot } from "./offlineStorage";

const MAX_CACHED_MESSAGES_PER_CHAT = 150;
const INSERT_CHUNK_SIZE = 50;

export function extractSearchTokens(raw: string): string[] {
  if (!raw) return [];
  const matches = raw.toLowerCase().match(/[a-z0-9]{2,}/g) || [];
  return [...new Set(matches.map((t) => t.slice(0, 48)))];
}

function buildSearchableBody(m: Message): string {
  if (m.deletedAt || m.e2eeLocked || m.messageType === "system") return "";
  const parts = [m.text];
  if (m.linkPreview?.title) parts.push(m.linkPreview.title);
  if (m.linkPreview?.domain) parts.push(m.linkPreview.domain);
  if (m.attachment?.name && !m.attachment.mimeType?.startsWith("audio/")) {
    parts.push(m.attachment.name);
  }
  return parts.filter(Boolean).join(" ").trim();
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function insertInChunks<T>(
  items: T[],
  insertBatch: (batch: T[]) => Promise<unknown>
): Promise<void> {
  for (let i = 0; i < items.length; i += INSERT_CHUNK_SIZE) {
    await insertBatch(items.slice(i, i + INSERT_CHUNK_SIZE));
  }
}

export const sqliteCache = {
  async init(): Promise<boolean> {
    const db = await getOrmDb();
    return db !== null;
  },

  async getAuthToken(): Promise<string | null> {
    const db = await getOrmDb();
    if (!db) return null;
    try {
      const rows = await db
        .select({ value: cacheMeta.value })
        .from(cacheMeta)
        .where(eq(cacheMeta.key, "auth_token"))
        .limit(1);
      const val = rows[0]?.value;
      return val && val.trim() ? val : null;
    } catch {
      return null;
    }
  },

  setAuthToken(token: string | null): Promise<void> {
    return enqueueDbWrite(async () => {
      const db = await getOrmDb();
      if (!db) return;
      try {
        if (token && token.trim()) {
          await db
            .insert(cacheMeta)
            .values({ key: "auth_token", value: token })
            .onConflictDoUpdate({
              target: cacheMeta.key,
              set: { value: token },
            });
        } else {
          await db.delete(cacheMeta).where(eq(cacheMeta.key, "auth_token"));
        }
      } catch {
        // Ignore write error
      }
    });
  },

  async loadSnapshot(): Promise<OfflineSnapshot | null> {
    const db = await getOrmDb();
    if (!db) return null;
    try {
      const metaRows = await db.select().from(cacheMeta);
      const meta = new Map(metaRows.map((r) => [r.key, r.value]));
      const userId = meta.get("user_id");
      const profile = parseJsonSafe<UserProfile | null>(
        meta.get("profile_json"),
        null
      );
      const settings = parseJsonSafe<AppSettings | null>(
        meta.get("settings_json"),
        null
      );
      if (!userId || !profile || !settings) {
        return null;
      }

      const convRows = await db
        .select()
        .from(conversations)
        .orderBy(asc(conversations.sortOrder));

      const mappedConversations: Conversation[] = [];
      const messageHasMoreByChat: Record<string, boolean> = {};
      const messageCursorByChat: Record<string, string | null> = {};

      for (const r of convRows) {
        const convExtra = parseJsonSafe<Partial<Conversation>>(r.extraJson, {});
        mappedConversations.push({
          ...convExtra,
          id: r.id,
          peerId: r.peerId ?? undefined,
          name: r.name,
          username: r.username,
          avatar: r.avatar,
          lastMessage: r.lastMessage,
          timestamp: r.timestamp,
          unread: r.unread,
          unreadCount: r.unreadCount,
          unreadAccent:
            r.unreadAccent === "secondary" || r.unreadAccent === "tertiary"
              ? r.unreadAccent
              : undefined,
          online: r.online,
          lastSeen: r.lastSeen ?? undefined,
          isTyping: r.isTyping,
          isBlockedByMe: r.isBlockedByMe,
          isBlockedByPeer: r.isBlockedByPeer,
        });
        messageHasMoreByChat[r.id] = r.hasMore;
        messageCursorByChat[r.id] = r.nextCursor ?? null;
      }

      const msgRows = await db
        .select()
        .from(messages)
        .orderBy(asc(messages.conversationId), asc(messages.seq));

      const messagesByChat: Record<string, Message[]> = {};
      for (const m of msgRows) {
        if (!messagesByChat[m.conversationId]) {
          messagesByChat[m.conversationId] = [];
        }
        const extra = parseJsonSafe<Partial<Message>>(m.extraJson, {});
        messagesByChat[m.conversationId].push({
          ...extra,
          id: m.id,
          conversationId: m.conversationId,
          senderId: m.senderId,
          clientMsgId: m.clientMsgId ?? undefined,
          text: m.text,
          timestamp: m.timestamp,
          createdAt: m.createdAt ?? undefined,
          isOwn: m.isOwn,
          status: (m.status as Message["status"]) ?? undefined,
          errorMessage: m.errorMessage ?? undefined,
        });
      }

      const contactRows = await db
        .select()
        .from(discoverContacts)
        .orderBy(asc(discoverContacts.sortOrder));

      const mappedContacts: DiscoverContact[] = contactRows.map((c) => ({
        id: c.id,
        name: c.name,
        username: c.username,
        bio: c.bio,
        avatar: c.avatar,
        added: c.added,
        connectionStatus:
          (c.connectionStatus as DiscoverContact["connectionStatus"]) ??
          undefined,
        pendingRequestId: c.pendingRequestId ?? undefined,
        online: c.online,
      }));

      const reqRows = await db
        .select()
        .from(connectionRequests)
        .orderBy(asc(connectionRequests.sortOrder));

      const incoming: PendingConnectionRequest[] = [];
      const outgoing: PendingConnectionRequest[] = [];
      for (const req of reqRows) {
        const parsedPeer = parseJsonSafe<PendingConnectionRequest["peer"]>(
          req.peerJson,
          {
            id: "",
            name: "User",
            username: "@user",
            bio: "",
            avatar: "",
            online: false,
          }
        );
        const item: PendingConnectionRequest = {
          id: req.id,
          requesterId: req.requesterId,
          recipientId: req.recipientId,
          status: req.status,
          createdAt: req.createdAt,
          peer: parsedPeer,
        };
        if (req.direction === "incoming") {
          incoming.push(item);
        } else {
          outgoing.push(item);
        }
      }

      return {
        userId,
        authToken: meta.get("auth_token") ?? null,
        profile,
        settings,
        conversations: mappedConversations,
        messagesByChat,
        messageHasMoreByChat,
        messageCursorByChat,
        discoverContacts: mappedContacts,
        pendingConnections: { incoming, outgoing },
        sessions: parseJsonSafe<UserSession[]>(
          meta.get("sessions_json"),
          []
        ),
        blockedUsers: parseJsonSafe<BlockedUser[]>(
          meta.get("blocked_users_json"),
          []
        ),
        lastSyncedAt: meta.get("last_synced_at") ?? new Date().toISOString(),
      };
    } catch {
      return null;
    }
  },

  saveSnapshot(snapshot: OfflineSnapshot): Promise<void> {
    return enqueueDbWrite(async () => {
      const db = await getOrmDb();
      if (!db) return;
      try {
        await db.transaction(async (tx) => {
          const metaPairs: { key: string; value: string }[] = [
            { key: "user_id", value: snapshot.userId },
            { key: "profile_json", value: JSON.stringify(snapshot.profile) },
            { key: "settings_json", value: JSON.stringify(snapshot.settings) },
            {
              key: "sessions_json",
              value: JSON.stringify(snapshot.sessions ?? []),
            },
            {
              key: "blocked_users_json",
              value: JSON.stringify(snapshot.blockedUsers ?? []),
            },
            { key: "last_synced_at", value: snapshot.lastSyncedAt },
          ];
          if (snapshot.authToken) {
            metaPairs.push({ key: "auth_token", value: snapshot.authToken });
          }

          for (const pair of metaPairs) {
            await tx
              .insert(cacheMeta)
              .values(pair)
              .onConflictDoUpdate({
                target: cacheMeta.key,
                set: { value: pair.value },
              });
          }

          await tx.delete(conversations);
          const convValues = snapshot.conversations.map((c, i) => {
            const convExtra: Partial<Conversation> = {};
            if (c.isGroup) convExtra.isGroup = true;
            if (c.description) convExtra.description = c.description;
            if (c.memberCount !== undefined) convExtra.memberCount = c.memberCount;
            if (c.onlineCount !== undefined) convExtra.onlineCount = c.onlineCount;
            if (c.myRole) convExtra.myRole = c.myRole;
            if (c.senderKeyEpoch !== undefined) {
              convExtra.senderKeyEpoch = c.senderKeyEpoch;
            }
            if (c.members && c.members.length > 0) convExtra.members = c.members;
            if (c.latestEnvelope) convExtra.latestEnvelope = c.latestEnvelope;

            return {
              id: c.id,
              peerId: c.peerId ?? null,
              name: c.name,
              username: c.username,
              avatar: c.avatar ?? "",
              lastMessage: c.lastMessage ?? "",
              timestamp: c.timestamp ?? "",
              unread: Boolean(c.unread),
              unreadCount: c.unreadCount ?? 0,
              unreadAccent: c.unreadAccent ?? null,
              online: Boolean(c.online),
              lastSeen: c.lastSeen ?? null,
              isTyping: Boolean(c.isTyping),
              isBlockedByMe: Boolean(c.isBlockedByMe),
              isBlockedByPeer: Boolean(c.isBlockedByPeer),
              hasMore: Boolean(snapshot.messageHasMoreByChat[c.id]),
              nextCursor: snapshot.messageCursorByChat[c.id] ?? null,
              extraJson:
                Object.keys(convExtra).length > 0
                  ? JSON.stringify(convExtra)
                  : null,
              sortOrder: i,
            };
          });
          await insertInChunks(convValues, (batch) =>
            tx.insert(conversations).values(batch)
          );

          await tx.delete(messages);
          await tx.delete(messageSearchTokens);
          const msgValues: (typeof messages.$inferInsert)[] = [];
          const tokenValues: (typeof messageSearchTokens.$inferInsert)[] = [];
          const ftsRows: Array<{
            id: string;
            conversationId: string;
            body: string;
          }> = [];
          const seenMsgIds = new Set<string>();
          for (const [chatId, list] of Object.entries(
            snapshot.messagesByChat
          )) {
            if (!Array.isArray(list)) continue;
            const trimmed =
              list.length > MAX_CACHED_MESSAGES_PER_CHAT
                ? list.slice(list.length - MAX_CACHED_MESSAGES_PER_CHAT)
                : list;
            for (let seq = 0; seq < trimmed.length; seq += 1) {
              const m = trimmed[seq];
              if (seenMsgIds.has(m.id)) continue;
              seenMsgIds.add(m.id);
              const extra: Partial<Message> = {};
              if (m.ciphertext) extra.ciphertext = m.ciphertext;
              if (m.nonce) extra.nonce = m.nonce;
              if (m.senderDeviceId) extra.senderDeviceId = m.senderDeviceId;
              if (m.keyEnvelopes) extra.keyEnvelopes = m.keyEnvelopes;
              if (m.senderKeyId !== undefined) extra.senderKeyId = m.senderKeyId;
              if (m.senderChainIter !== undefined) {
                extra.senderChainIter = m.senderChainIter;
              }
              if (m.senderSignature) extra.senderSignature = m.senderSignature;
              if (m.senderName) extra.senderName = m.senderName;
              if (m.senderUsername) extra.senderUsername = m.senderUsername;
              if (m.senderAvatar) extra.senderAvatar = m.senderAvatar;
              if (m.messageType) extra.messageType = m.messageType;
              if (m.e2eeLocked) extra.e2eeLocked = m.e2eeLocked;
              if (m.replyToId) extra.replyToId = m.replyToId;
              if (m.replyTo) extra.replyTo = m.replyTo;
              if (m.attachment) extra.attachment = m.attachment;
              if (m.attachmentMeta) extra.attachmentMeta = m.attachmentMeta;
              if (m.linkPreview) extra.linkPreview = m.linkPreview;
              if (m.reactions && m.reactions.length > 0) {
                extra.reactions = m.reactions;
              }
              if (m.editedAt) extra.editedAt = m.editedAt;
              if (m.deletedAt) extra.deletedAt = m.deletedAt;

              const convId = m.conversationId ?? chatId;
              msgValues.push({
                id: m.id,
                conversationId: convId,
                senderId: m.senderId,
                clientMsgId: m.clientMsgId ?? null,
                text: m.text,
                timestamp: m.timestamp,
                createdAt: m.createdAt ?? null,
                isOwn: Boolean(m.isOwn),
                status: m.status ?? null,
                errorMessage: m.errorMessage ?? null,
                extraJson:
                  Object.keys(extra).length > 0 ? JSON.stringify(extra) : null,
                seq,
              });

              const searchBody = buildSearchableBody(m);
              if (searchBody) {
                ftsRows.push({
                  id: m.id,
                  conversationId: convId,
                  body: searchBody,
                });
                for (const tok of extractSearchTokens(searchBody)) {
                  tokenValues.push({
                    token: tok,
                    messageId: m.id,
                    conversationId: convId,
                    seq,
                  });
                }
              }
            }
          }
          await insertInChunks(msgValues, (batch) =>
            tx.insert(messages).values(batch)
          );
          await insertInChunks(tokenValues, (batch) =>
            tx.insert(messageSearchTokens).values(batch)
          );

          if (isSqliteFts5Supported()) {
            const rawDb = await getRawSqliteDb();
            if (rawDb) {
              try {
                await rawDb.execAsync("DELETE FROM messages_fts;");
                const stmt = await rawDb.prepareAsync(
                  "INSERT INTO messages_fts (message_id, conversation_id, body) VALUES (?, ?, ?);"
                );
                try {
                  for (const row of ftsRows) {
                    await stmt.executeAsync([row.id, row.conversationId, row.body]);
                  }
                } finally {
                  await stmt.finalizeAsync();
                }
              } catch {
                // Ignore FTS rebuild failure cleanly
              }
            }
          }

          await tx.delete(discoverContacts);
          const contactValues = snapshot.discoverContacts.map((c, i) => ({
            id: c.id,
            name: c.name,
            username: c.username,
            bio: c.bio ?? "",
            avatar: c.avatar ?? "",
            added: Boolean(c.added),
            connectionStatus: c.connectionStatus ?? null,
            pendingRequestId: c.pendingRequestId ?? null,
            online: Boolean(c.online),
            sortOrder: i,
          }));
          await insertInChunks(contactValues, (batch) =>
            tx.insert(discoverContacts).values(batch)
          );

          await tx.delete(connectionRequests);
          let reqOrder = 0;
          const reqValues: (typeof connectionRequests.$inferInsert)[] = [
            ...snapshot.pendingConnections.incoming.map((req) => ({
              id: req.id,
              direction: "incoming",
              requesterId: req.requesterId,
              recipientId: req.recipientId,
              status: req.status,
              createdAt: req.createdAt,
              peerJson: JSON.stringify(req.peer),
              sortOrder: reqOrder++,
            })),
            ...snapshot.pendingConnections.outgoing.map((req) => ({
              id: req.id,
              direction: "outgoing",
              requesterId: req.requesterId,
              recipientId: req.recipientId,
              status: req.status,
              createdAt: req.createdAt,
              peerJson: JSON.stringify(req.peer),
              sortOrder: reqOrder++,
            })),
          ];
          await insertInChunks(reqValues, (batch) =>
            tx.insert(connectionRequests).values(batch)
          );
        });
      } catch {
        // Ignore SQLite snapshot write error
      }
    });
  },

  async loadOutbox(): Promise<OfflineQueueItem[]> {
    const db = await getOrmDb();
    if (!db) return [];
    try {
      const rows = await db
        .select()
        .from(outboxQueue)
        .orderBy(asc(outboxQueue.seq));

      const items: OfflineQueueItem[] = [];
      for (const r of rows) {
        const parsed = parseJsonSafe<OfflineQueueItem | null>(
          r.payloadJson,
          null
        );
        if (parsed && parsed.id && parsed.type) {
          items.push({
            ...parsed,
            attempts: r.attempts,
            lastError: r.lastError ?? parsed.lastError,
          });
        }
      }
      return items;
    } catch {
      return [];
    }
  },

  saveOutbox(items: OfflineQueueItem[]): Promise<void> {
    return enqueueDbWrite(async () => {
      const db = await getOrmDb();
      if (!db) return;
      try {
        await db.transaction(async (tx) => {
          await tx.delete(outboxQueue);
          const rows = items.map((item, seq) => ({
            id: item.id,
            type: item.type,
            payloadJson: JSON.stringify(item),
            createdAt: item.createdAt,
            attempts: item.attempts ?? 0,
            lastError: item.lastError ?? null,
            seq,
          }));
          await insertInChunks(rows, (batch) =>
            tx.insert(outboxQueue).values(batch)
          );
        });
      } catch {
        // Ignore SQLite outbox write error
      }
    });
  },

  async searchMessages(
    rawQuery: string,
    opts?: { conversationId?: string; limit?: number }
  ): Promise<OfflineMessageSearchHit[]> {
    const cleanQuery = rawQuery.trim();
    if (!cleanQuery) return [];
    const limit = Math.min(Math.max(opts?.limit ?? 40, 1), 100);
    const db = await getOrmDb();
    if (!db) return [];

    try {
      let candidateIds: string[] = [];
      const tokens = extractSearchTokens(cleanQuery);

      if (isSqliteFts5Supported() && tokens.length > 0) {
        const rawDb = await getRawSqliteDb();
        if (rawDb) {
          const ftsExpr = tokens.map((t) => `${t}*`).join(" AND ");
          const sqlText = opts?.conversationId
            ? "SELECT message_id FROM messages_fts WHERE messages_fts MATCH ? AND conversation_id = ? LIMIT ?"
            : "SELECT message_id FROM messages_fts WHERE messages_fts MATCH ? LIMIT ?";
          const sqlParams = opts?.conversationId
            ? [ftsExpr, opts.conversationId, limit * 2]
            : [ftsExpr, limit * 2];
          const rows = await rawDb.getAllAsync<{ message_id: string }>(
            sqlText,
            sqlParams
          );
          candidateIds = rows.map((r) => r.message_id);
        }
      }

      // Token index prefix intersection (fast on Expo Web wa-sqlite.wasm & fallback)
      if (candidateIds.length === 0 && tokens.length > 0) {
        let intersection: Set<string> | null = null;
        for (const tok of tokens) {
          const tokCond = like(messageSearchTokens.token, `${tok}%`);
          const whereExpr = opts?.conversationId
            ? and(
                tokCond,
                eq(messageSearchTokens.conversationId, opts.conversationId)
              )
            : tokCond;
          const rows = await db
            .select({ messageId: messageSearchTokens.messageId })
            .from(messageSearchTokens)
            .where(whereExpr)
            .limit(250);
          const idSet = new Set(rows.map((r) => r.messageId));
          if (intersection === null) {
            intersection = idSet;
          } else {
            const current: Set<string> = intersection;
            intersection = new Set(
              Array.from(current).filter((id) => idSet.has(id))
            );
          }
          if (intersection.size === 0) break;
        }
        if (intersection && intersection.size > 0) {
          candidateIds = Array.from(intersection).slice(0, limit * 2);
        }
      }

      // Substring LIKE fallback for short (<2 char) or punctuated queries
      if (candidateIds.length === 0) {
        const lowerSub = `%${cleanQuery.toLowerCase()}%`;
        const rows = await db
          .select({ id: messages.id })
          .from(messages)
          .where(
            opts?.conversationId
              ? and(
                  eq(messages.conversationId, opts.conversationId),
                  like(messages.text, lowerSub)
                )
              : like(messages.text, lowerSub)
          )
          .orderBy(desc(messages.seq))
          .limit(limit);
        candidateIds = rows.map((r) => r.id);
      }

      if (candidateIds.length === 0) return [];

      const [matchedRows, convRows] = await Promise.all([
        db
          .select()
          .from(messages)
          .where(inArray(messages.id, candidateIds))
          .orderBy(desc(messages.createdAt), desc(messages.seq))
          .limit(limit),
        db.select().from(conversations),
      ]);

      const convMap = new Map(
        convRows.map((c) => {
          const extra = parseJsonSafe<Partial<Conversation>>(c.extraJson, {});
          return [
            c.id,
            {
              name: c.name,
              isGroup: Boolean(extra.isGroup),
            },
          ];
        })
      );

      const hits: OfflineMessageSearchHit[] = [];
      for (const m of matchedRows) {
        const extra = parseJsonSafe<Partial<Message>>(m.extraJson, {});
        if (extra.deletedAt || extra.e2eeLocked || extra.messageType === "system") {
          continue;
        }
        const convMeta = convMap.get(m.conversationId);
        hits.push({
          messageId: m.id,
          conversationId: m.conversationId,
          conversationName: convMeta?.name || "Conversation",
          isGroup: convMeta?.isGroup,
          senderName: extra.senderName,
          isOwn: m.isOwn,
          text: m.text,
          timestamp: m.timestamp,
          createdAt: m.createdAt ?? undefined,
        });
      }
      return hits;
    } catch {
      return [];
    }
  },

  clearAll(): Promise<void> {
    return enqueueDbWrite(async () => {
      const db = await getOrmDb();
      if (!db) return;
      try {
        await db.transaction(async (tx) => {
          await tx.delete(cacheMeta);
          await tx.delete(conversations);
          await tx.delete(messages);
          await tx.delete(messageSearchTokens);
          await tx.delete(discoverContacts);
          await tx.delete(connectionRequests);
          await tx.delete(outboxQueue);
        });
        if (isSqliteFts5Supported()) {
          const rawDb = await getRawSqliteDb();
          await rawDb?.execAsync("DELETE FROM messages_fts;").catch(() => {});
        }
      } catch {
        // Ignore clear error
      }
    });
  },
};
