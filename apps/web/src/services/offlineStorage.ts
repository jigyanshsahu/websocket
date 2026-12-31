import type {
  AppSettings,
  BlockedUser,
  Conversation,
  DiscoverContact,
  LinkPreview,
  Message,
  OfflineMessageSearchHit,
  PendingConnectionRequest,
  UserProfile,
  UserSession,
} from "@/types";
import { offlineDb } from "./offlineDb";

const STORAGE_PREFIX = "krypt_web_offline_v1:";
const MAX_CACHED_MESSAGES_PER_CHAT = 150;

export interface OfflineSnapshot {
  userId: string;
  authToken?: string | null;
  profile: UserProfile;
  settings: AppSettings;
  conversations: Conversation[];
  messagesByChat: Record<string, Message[]>;
  messageHasMoreByChat: Record<string, boolean>;
  messageCursorByChat: Record<string, string | null>;
  discoverContacts: DiscoverContact[];
  pendingConnections: {
    incoming: PendingConnectionRequest[];
    outgoing: PendingConnectionRequest[];
  };
  sessions: UserSession[];
  blockedUsers: BlockedUser[];
  lastSyncedAt: string;
}

export type OfflineQueueItem =
  | {
      id: string;
      type: "send_message";
      chatId: string;
      text: string;
      replyToId?: string;
      linkPreview?: LinkPreview;
      clientMsgId: string;
      createdAt: string;
      attempts: number;
      lastError?: string;
    }
  | {
      id: string;
      type: "send_attachment";
      chatId: string;
      text: string;
      replyToId?: string;
      clientMsgId: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      rawBase64: string;
      durationMs?: number;
      waveform?: number[];
      createdAt: string;
      attempts: number;
      lastError?: string;
    }
  | {
      id: string;
      type: "edit_message";
      chatId: string;
      messageId: string;
      text: string;
      createdAt: string;
      attempts: number;
      lastError?: string;
    }
  | {
      id: string;
      type: "delete_message";
      chatId: string;
      messageId: string;
      createdAt: string;
      attempts: number;
      lastError?: string;
    }
  | {
      id: string;
      type: "toggle_reaction";
      chatId: string;
      messageId: string;
      emoji: string;
      action: "add" | "remove";
      createdAt: string;
      attempts: number;
      lastError?: string;
    }
  | {
      id: string;
      type: "mark_read";
      chatId: string;
      sendReadReceipt: boolean;
      createdAt: string;
      attempts: number;
      lastError?: string;
    }
  | {
      id: string;
      type: "clear_chat";
      chatId: string;
      createdAt: string;
      attempts: number;
      lastError?: string;
    }
  | {
      id: string;
      type: "connection_request";
      targetUserId?: string;
      username?: string;
      createdAt: string;
      attempts: number;
      lastError?: string;
    }
  | {
      id: string;
      type: "connection_cancel";
      requestId: string;
      createdAt: string;
      attempts: number;
      lastError?: string;
    }
  | {
      id: string;
      type: "connection_respond";
      requestId: string;
      action: "accept" | "decline";
      createdAt: string;
      attempts: number;
      lastError?: string;
    }
  | {
      id: string;
      type: "block_user";
      userId: string;
      createdAt: string;
      attempts: number;
      lastError?: string;
    }
  | {
      id: string;
      type: "unblock_user";
      userId: string;
      createdAt: string;
      attempts: number;
      lastError?: string;
    }
  | {
      id: string;
      type: "update_profile";
      patch: {
        name?: string;
        username?: string;
        bio?: string;
        avatar?: string;
      };
      createdAt: string;
      attempts: number;
      lastError?: string;
    }
  | {
      id: string;
      type: "update_settings";
      patch: {
        appearance?: "light" | "dark";
        readReceipts?: boolean;
        messagePreviews?: boolean;
      };
      createdAt: string;
      attempts: number;
      lastError?: string;
    };

const AUTH_TOKEN_KEY = `${STORAGE_PREFIX}auth_token`;
const SNAPSHOT_KEY = `${STORAGE_PREFIX}snapshot`;
const OUTBOX_KEY = `${STORAGE_PREFIX}outbox`;

function readRaw(key: string): string | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Ignore storage read error
  }
  return null;
}

function writeRaw(key: string, value: string): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage write error
  }
}

function removeRaw(key: string): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage remove error
  }
}

function trimMessagesForStorage(
  messagesByChat: Record<string, Message[]>
): Record<string, Message[]> {
  const trimmed: Record<string, Message[]> = {};
  for (const [chatId, msgs] of Object.entries(messagesByChat)) {
    if (!Array.isArray(msgs)) continue;
    trimmed[chatId] =
      msgs.length > MAX_CACHED_MESSAGES_PER_CHAT
        ? msgs.slice(msgs.length - MAX_CACHED_MESSAGES_PER_CHAT)
        : msgs;
  }
  return trimmed;
}

export const offlineStorage = {
  async initAsync(): Promise<boolean> {
    return offlineDb.init();
  },

  getAuthToken(): string | null {
    const raw = readRaw(AUTH_TOKEN_KEY);
    return raw && raw.trim() ? raw : null;
  },

  async getAuthTokenAsync(): Promise<string | null> {
    const fromIdb = await offlineDb.getAuthToken();
    if (fromIdb) {
      writeRaw(AUTH_TOKEN_KEY, fromIdb);
      return fromIdb;
    }
    const fallback = this.getAuthToken();
    if (fallback) void offlineDb.setAuthToken(fallback);
    return fallback;
  },

  setAuthToken(token: string | null): void {
    if (token && token.trim()) {
      writeRaw(AUTH_TOKEN_KEY, token);
    } else {
      removeRaw(AUTH_TOKEN_KEY);
    }
    void offlineDb.setAuthToken(token);
  },

  loadSnapshot(): OfflineSnapshot | null {
    const raw = readRaw(SNAPSHOT_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as OfflineSnapshot;
      if (!parsed || typeof parsed !== "object" || !parsed.userId) return null;
      return parsed;
    } catch {
      return null;
    }
  },

  async loadSnapshotAsync(): Promise<OfflineSnapshot | null> {
    const fromIdb = await offlineDb.loadSnapshot();
    if (fromIdb) return fromIdb;
    const fallback = this.loadSnapshot();
    if (fallback) void offlineDb.saveSnapshot(fallback);
    return fallback;
  },

  saveSnapshot(snapshot: OfflineSnapshot): void {
    const compact: OfflineSnapshot = {
      ...snapshot,
      messagesByChat: trimMessagesForStorage(snapshot.messagesByChat),
    };
    try {
      writeRaw(SNAPSHOT_KEY, JSON.stringify(compact));
    } catch {
      // Ignore serialization error
    }
    void offlineDb.saveSnapshot(compact);
  },

  loadOutbox(): OfflineQueueItem[] {
    const raw = readRaw(OUTBOX_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as OfflineQueueItem[]) : [];
    } catch {
      return [];
    }
  },

  async loadOutboxAsync(): Promise<OfflineQueueItem[]> {
    const fromIdb = await offlineDb.loadOutbox();
    if (fromIdb.length > 0) return fromIdb;
    const fallback = this.loadOutbox();
    if (fallback.length > 0) void offlineDb.saveOutbox(fallback);
    return fallback;
  },

  saveOutbox(items: OfflineQueueItem[]): void {
    try {
      writeRaw(OUTBOX_KEY, JSON.stringify(items));
    } catch {
      // Ignore serialization error
    }
    void offlineDb.saveOutbox(items);
  },

  async searchMessages(
    query: string,
    opts?: { conversationId?: string; limit?: number }
  ): Promise<OfflineMessageSearchHit[]> {
    const clean = query.trim().toLowerCase();
    if (!clean) return [];

    const idbHits = await offlineDb.searchMessages(query, opts);
    if (idbHits.length > 0) return idbHits;

    const snapshot = this.loadSnapshot();
    if (!snapshot) return [];
    const convMap = new Map(snapshot.conversations.map((c) => [c.id, c]));
    const terms = clean.split(/\s+/).filter(Boolean);
    const out: OfflineMessageSearchHit[] = [];
    const targetChats = opts?.conversationId
      ? [[opts.conversationId, snapshot.messagesByChat[opts.conversationId] ?? []] as const]
      : Object.entries(snapshot.messagesByChat);

    for (const [chatId, msgs] of targetChats) {
      const conv = convMap.get(chatId);
      for (let i = msgs.length - 1; i >= 0; i -= 1) {
        const m = msgs[i];
        if (m.deletedAt || m.e2eeLocked || m.messageType === "system") continue;
        const hay = `${m.text} ${m.linkPreview?.title || ""} ${
          m.linkPreview?.domain || ""
        }`.toLowerCase();
        if (terms.every((t) => hay.includes(t))) {
          out.push({
            messageId: m.id,
            conversationId: chatId,
            conversationName: conv?.name || "Conversation",
            isGroup: conv?.isGroup,
            senderName: m.senderName,
            isOwn: m.isOwn,
            text: m.text,
            timestamp: m.timestamp,
            createdAt: m.createdAt,
          });
          if (out.length >= (opts?.limit ?? 40)) return out;
        }
      }
    }
    return out;
  },

  clearAll(): void {
    removeRaw(SNAPSHOT_KEY);
    removeRaw(OUTBOX_KEY);
    void offlineDb.clearAll();
  },
};
