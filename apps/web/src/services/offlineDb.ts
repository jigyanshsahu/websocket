import { openDB, type DBSchema, type IDBPDatabase } from "idb";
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
} from "@/types";
import type { OfflineQueueItem, OfflineSnapshot } from "./offlineStorage";

const DB_NAME = "krypt_web_cache_v1";
const DB_VERSION = 1;
const MAX_CACHED_MESSAGES_PER_CHAT = 150;

interface KryptWebDbSchema extends DBSchema {
  meta: {
    key: string;
    value: { key: string; value: string };
  };
  conversations: {
    key: string;
    value: { id: string; sortOrder: number; data: Conversation };
  };
  messages: {
    key: string;
    value: { id: string; conversationId: string; seq: number; data: Message };
    indexes: { by_conv: string };
  };
  search_tokens: {
    key: string;
    value: {
      id: string;
      token: string;
      messageId: string;
      conversationId: string;
      seq: number;
    };
    indexes: { by_token: string };
  };
  contacts: {
    key: string;
    value: { id: string; sortOrder: number; data: DiscoverContact };
  };
  connection_requests: {
    key: string;
    value: {
      id: string;
      direction: "incoming" | "outgoing";
      sortOrder: number;
      data: PendingConnectionRequest;
    };
  };
  outbox: {
    key: string;
    value: { id: string; seq: number; data: OfflineQueueItem };
  };
}

let dbPromise: Promise<IDBPDatabase<KryptWebDbSchema> | null> | null = null;
let writeChain: Promise<void> = Promise.resolve();

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = writeChain.then(task, task);
  writeChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function getDb(): Promise<IDBPDatabase<KryptWebDbSchema> | null> {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return null;
  }
  if (!dbPromise) {
    dbPromise = openDB<KryptWebDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta", { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains("conversations")) {
          db.createObjectStore("conversations", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("messages")) {
          const msgStore = db.createObjectStore("messages", { keyPath: "id" });
          msgStore.createIndex("by_conv", "conversationId");
        }
        if (!db.objectStoreNames.contains("search_tokens")) {
          const tokStore = db.createObjectStore("search_tokens", {
            keyPath: "id",
          });
          tokStore.createIndex("by_token", "token");
        }
        if (!db.objectStoreNames.contains("contacts")) {
          db.createObjectStore("contacts", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("connection_requests")) {
          db.createObjectStore("connection_requests", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("outbox")) {
          db.createObjectStore("outbox", { keyPath: "id" });
        }
      },
    }).catch(() => {
      dbPromise = null;
      return null;
    });
  }
  return dbPromise;
}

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

function parseJsonSafe<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const offlineDb = {
  async init(): Promise<boolean> {
    const db = await getDb();
    return db !== null;
  },

  async getAuthToken(): Promise<string | null> {
    const db = await getDb();
    if (!db) return null;
    try {
      const row = await db.get("meta", "auth_token");
      return row?.value?.trim() ? row.value : null;
    } catch {
      return null;
    }
  },

  setAuthToken(token: string | null): Promise<void> {
    return enqueueWrite(async () => {
      const db = await getDb();
      if (!db) return;
      try {
        if (token && token.trim()) {
          await db.put("meta", { key: "auth_token", value: token });
        } else {
          await db.delete("meta", "auth_token");
        }
      } catch {
        // Ignore IndexedDB errors
      }
    });
  },

  async loadSnapshot(): Promise<OfflineSnapshot | null> {
    const db = await getDb();
    if (!db) return null;
    try {
      const metaRows = await db.getAll("meta");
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
      if (!userId || !profile || !settings) return null;

      const [convRows, msgRows, contactRows, reqRows] = await Promise.all([
        db.getAll("conversations"),
        db.getAll("messages"),
        db.getAll("contacts"),
        db.getAll("connection_requests"),
      ]);

      convRows.sort((a, b) => a.sortOrder - b.sortOrder);
      const conversations = convRows.map((r) => r.data);
      const messageHasMoreByChat = parseJsonSafe<Record<string, boolean>>(
        meta.get("has_more_json"),
        {}
      );
      const messageCursorByChat = parseJsonSafe<Record<string, string | null>>(
        meta.get("cursors_json"),
        {}
      );

      msgRows.sort((a, b) => a.seq - b.seq);
      const messagesByChat: Record<string, Message[]> = {};
      for (const r of msgRows) {
        if (!messagesByChat[r.conversationId]) {
          messagesByChat[r.conversationId] = [];
        }
        messagesByChat[r.conversationId].push(r.data);
      }

      contactRows.sort((a, b) => a.sortOrder - b.sortOrder);
      const discoverContacts = contactRows.map((c) => c.data);

      reqRows.sort((a, b) => a.sortOrder - b.sortOrder);
      const incoming: PendingConnectionRequest[] = [];
      const outgoing: PendingConnectionRequest[] = [];
      for (const r of reqRows) {
        if (r.direction === "incoming") incoming.push(r.data);
        else outgoing.push(r.data);
      }

      return {
        userId,
        authToken: meta.get("auth_token") ?? null,
        profile,
        settings,
        conversations,
        messagesByChat,
        messageHasMoreByChat,
        messageCursorByChat,
        discoverContacts,
        pendingConnections: { incoming, outgoing },
        sessions: parseJsonSafe<UserSession[]>(meta.get("sessions_json"), []),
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
    return enqueueWrite(async () => {
      const db = await getDb();
      if (!db) return;
      try {
        const tx = db.transaction(
          [
            "meta",
            "conversations",
            "messages",
            "search_tokens",
            "contacts",
            "connection_requests",
          ],
          "readwrite"
        );

        const metaPairs: Array<{ key: string; value: string }> = [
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
          {
            key: "has_more_json",
            value: JSON.stringify(snapshot.messageHasMoreByChat ?? {}),
          },
          {
            key: "cursors_json",
            value: JSON.stringify(snapshot.messageCursorByChat ?? {}),
          },
          { key: "last_synced_at", value: snapshot.lastSyncedAt },
        ];
        if (snapshot.authToken) {
          metaPairs.push({ key: "auth_token", value: snapshot.authToken });
        }
        for (const p of metaPairs) {
          await tx.objectStore("meta").put(p);
        }

        const convStore = tx.objectStore("conversations");
        await convStore.clear();
        for (let i = 0; i < snapshot.conversations.length; i += 1) {
          const c = snapshot.conversations[i];
          await convStore.put({ id: c.id, sortOrder: i, data: c });
        }

        const msgStore = tx.objectStore("messages");
        const tokStore = tx.objectStore("search_tokens");
        await msgStore.clear();
        await tokStore.clear();

        const seenIds = new Set<string>();
        for (const [chatId, list] of Object.entries(snapshot.messagesByChat)) {
          if (!Array.isArray(list)) continue;
          const trimmed =
            list.length > MAX_CACHED_MESSAGES_PER_CHAT
              ? list.slice(list.length - MAX_CACHED_MESSAGES_PER_CHAT)
              : list;
          for (let seq = 0; seq < trimmed.length; seq += 1) {
            const m = trimmed[seq];
            if (seenIds.has(m.id)) continue;
            seenIds.add(m.id);
            const convId = m.conversationId ?? chatId;
            await msgStore.put({ id: m.id, conversationId: convId, seq, data: m });

            const body = buildSearchableBody(m);
            if (body) {
              for (const tok of extractSearchTokens(body)) {
                await tokStore.put({
                  id: `${tok}::${m.id}`,
                  token: tok,
                  messageId: m.id,
                  conversationId: convId,
                  seq,
                });
              }
            }
          }
        }

        const contactStore = tx.objectStore("contacts");
        await contactStore.clear();
        for (let i = 0; i < snapshot.discoverContacts.length; i += 1) {
          const c = snapshot.discoverContacts[i];
          await contactStore.put({ id: c.id, sortOrder: i, data: c });
        }

        const reqStore = tx.objectStore("connection_requests");
        await reqStore.clear();
        let reqOrder = 0;
        for (const r of snapshot.pendingConnections.incoming) {
          await reqStore.put({
            id: r.id,
            direction: "incoming",
            sortOrder: reqOrder++,
            data: r,
          });
        }
        for (const r of snapshot.pendingConnections.outgoing) {
          await reqStore.put({
            id: r.id,
            direction: "outgoing",
            sortOrder: reqOrder++,
            data: r,
          });
        }

        await tx.done;
      } catch {
        // Ignore IDB write error
      }
    });
  },

  async searchMessages(
    rawQuery: string,
    opts?: { conversationId?: string; limit?: number }
  ): Promise<OfflineMessageSearchHit[]> {
    const clean = rawQuery.trim();
    if (!clean) return [];
    const limit = Math.min(Math.max(opts?.limit ?? 40, 1), 100);
    const db = await getDb();
    if (!db) return [];

    try {
      const tokens = extractSearchTokens(clean);
      let candidateIds: string[] = [];

      if (tokens.length > 0 && typeof IDBKeyRange !== "undefined") {
        let intersection: Set<string> | null = null;
        for (const tok of tokens) {
          const range = IDBKeyRange.bound(tok, `${tok}\uffff`);
          const matches = await db.getAllFromIndex(
            "search_tokens",
            "by_token",
            range,
            300
          );
          const filtered = opts?.conversationId
            ? matches.filter((m) => m.conversationId === opts.conversationId)
            : matches;
          const idSet = new Set(filtered.map((m) => m.messageId));
          if (intersection === null) {
            intersection = idSet;
          } else {
            const cur: Set<string> = intersection;
            intersection = new Set(
              Array.from(cur).filter((id) => idSet.has(id))
            );
          }
          if (intersection.size === 0) break;
        }
        if (intersection && intersection.size > 0) {
          candidateIds = Array.from(intersection).slice(0, limit * 2);
        }
      }

      let matchedRecords: Array<{
        id: string;
        conversationId: string;
        seq: number;
        data: Message;
      }> = [];

      if (candidateIds.length > 0) {
        const fetched = await Promise.all(
          candidateIds.map((id) => db.get("messages", id))
        );
        matchedRecords = fetched.filter(
          (r): r is NonNullable<typeof r> => Boolean(r)
        );
      } else {
        const lower = clean.toLowerCase();
        const pool = opts?.conversationId
          ? await db.getAllFromIndex("messages", "by_conv", opts.conversationId)
          : await db.getAll("messages");
        matchedRecords = pool.filter((r) =>
          buildSearchableBody(r.data).toLowerCase().includes(lower)
        );
      }

      matchedRecords.sort((a, b) => {
        const at = a.data.createdAt ? Date.parse(a.data.createdAt) : 0;
        const bt = b.data.createdAt ? Date.parse(b.data.createdAt) : 0;
        if (bt !== at) return bt - at;
        return b.seq - a.seq;
      });

      const convRows = await db.getAll("conversations");
      const convMap = new Map(convRows.map((c) => [c.id, c.data]));

      const hits: OfflineMessageSearchHit[] = [];
      for (const rec of matchedRecords) {
        const m = rec.data;
        if (m.deletedAt || m.e2eeLocked || m.messageType === "system") continue;
        const conv = convMap.get(rec.conversationId);
        hits.push({
          messageId: m.id,
          conversationId: rec.conversationId,
          conversationName: conv?.name || "Conversation",
          isGroup: conv?.isGroup,
          senderName: m.senderName,
          isOwn: m.isOwn,
          text: m.text,
          timestamp: m.timestamp,
          createdAt: m.createdAt,
        });
        if (hits.length >= limit) break;
      }
      return hits;
    } catch {
      return [];
    }
  },

  async loadOutbox(): Promise<OfflineQueueItem[]> {
    const db = await getDb();
    if (!db) return [];
    try {
      const rows = await db.getAll("outbox");
      rows.sort((a, b) => a.seq - b.seq);
      return rows.map((r) => r.data);
    } catch {
      return [];
    }
  },

  saveOutbox(items: OfflineQueueItem[]): Promise<void> {
    return enqueueWrite(async () => {
      const db = await getDb();
      if (!db) return;
      try {
        const tx = db.transaction("outbox", "readwrite");
        const store = tx.objectStore("outbox");
        await store.clear();
        for (let i = 0; i < items.length; i += 1) {
          await store.put({ id: items[i].id, seq: i, data: items[i] });
        }
        await tx.done;
      } catch {
        // Ignore IDB write error
      }
    });
  },

  clearAll(): Promise<void> {
    return enqueueWrite(async () => {
      const db = await getDb();
      if (!db) return;
      try {
        const tx = db.transaction(
          [
            "meta",
            "conversations",
            "messages",
            "search_tokens",
            "contacts",
            "connection_requests",
            "outbox",
          ],
          "readwrite"
        );
        await Promise.all([
          tx.objectStore("meta").clear(),
          tx.objectStore("conversations").clear(),
          tx.objectStore("messages").clear(),
          tx.objectStore("search_tokens").clear(),
          tx.objectStore("contacts").clear(),
          tx.objectStore("connection_requests").clear(),
          tx.objectStore("outbox").clear(),
        ]);
        await tx.done;
      } catch {
        // Ignore clear error
      }
    });
  },
};
