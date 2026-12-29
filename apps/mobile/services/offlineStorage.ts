import { Platform } from "react-native";
import {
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
} from "../types";
import { sqliteCache } from "./sqliteCache";

const STORAGE_PREFIX = "krypt_offline_v1:";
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
    };

const memoryFallback = new Map<string, string>();

function canUseLocalStorage(): boolean {
  try {
    return (
      Platform.OS === "web" &&
      typeof window !== "undefined" &&
      typeof window.localStorage !== "undefined"
    );
  } catch {
    return false;
  }
}

interface NativeFsHelper {
  read(key: string): string | null;
  write(key: string, val: string): void;
  remove(key: string): void;
}

let nativeFsCache: NativeFsHelper | null | undefined = undefined;

function getNativeFs(): NativeFsHelper | null {
  if (Platform.OS === "web") return null;
  if (nativeFsCache !== undefined) return nativeFsCache;
  try {
    // Dynamically resolve expo-file-system on native without breaking web builds
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require("expo-file-system") as {
      File?: new (...uris: unknown[]) => {
        exists: boolean;
        textSync?: () => string;
        write: (content: string) => void;
        delete: () => void;
      };
      Paths?: { document: unknown };
    };
    if (!fs?.File || !fs?.Paths?.document) {
      nativeFsCache = null;
      return null;
    }
    const { File: FsFile, Paths } = fs;
    const safeFile = (key: string) => {
      const sanitized = key.replace(/[^a-zA-Z0-9._-]/g, "_");
      return new FsFile(Paths.document, `krypt_${sanitized}.json`);
    };
    nativeFsCache = {
      read(key: string) {
        try {
          const f = safeFile(key);
          if (!f.exists || typeof f.textSync !== "function") return null;
          return f.textSync();
        } catch {
          return null;
        }
      },
      write(key: string, val: string) {
        try {
          const f = safeFile(key);
          f.write(val);
        } catch {
          // Ignore disk write failure
        }
      },
      remove(key: string) {
        try {
          const f = safeFile(key);
          if (f.exists) f.delete();
        } catch {
          // Ignore disk delete failure
        }
      },
    };
    return nativeFsCache;
  } catch {
    nativeFsCache = null;
    return null;
  }
}

function readRaw(key: string): string | null {
  const fullKey = `${STORAGE_PREFIX}${key}`;
  if (canUseLocalStorage()) {
    try {
      return window.localStorage.getItem(fullKey);
    } catch {
      return memoryFallback.get(fullKey) ?? null;
    }
  }
  const mem = memoryFallback.get(fullKey);
  if (mem !== undefined) return mem;
  const nativeFs = getNativeFs();
  if (nativeFs) {
    const disk = nativeFs.read(fullKey);
    if (disk !== null) {
      memoryFallback.set(fullKey, disk);
      return disk;
    }
  }
  return null;
}

function writeRaw(key: string, value: string): void {
  const fullKey = `${STORAGE_PREFIX}${key}`;
  memoryFallback.set(fullKey, value);
  if (canUseLocalStorage()) {
    try {
      window.localStorage.setItem(fullKey, value);
      return;
    } catch {
      // Fall back to memory if quota exceeded
    }
  }
  const nativeFs = getNativeFs();
  if (nativeFs) {
    nativeFs.write(fullKey, value);
  }
}

function removeRaw(key: string): void {
  const fullKey = `${STORAGE_PREFIX}${key}`;
  memoryFallback.delete(fullKey);
  if (canUseLocalStorage()) {
    try {
      window.localStorage.removeItem(fullKey);
    } catch {
      // Ignore
    }
  }
  const nativeFs = getNativeFs();
  if (nativeFs) {
    nativeFs.remove(fullKey);
  }
}

function trimMessagesForStorage(
  messagesByChat: Record<string, Message[]>
): Record<string, Message[]> {
  const trimmed: Record<string, Message[]> = {};
  for (const [chatId, list] of Object.entries(messagesByChat)) {
    if (!Array.isArray(list)) continue;
    trimmed[chatId] =
      list.length > MAX_CACHED_MESSAGES_PER_CHAT
        ? list.slice(list.length - MAX_CACHED_MESSAGES_PER_CHAT)
        : list;
  }
  return trimmed;
}

const SNAPSHOT_KEY = "snapshot";
const OUTBOX_KEY = "outbox";
const AUTH_TOKEN_KEY = "auth_token";

export const offlineStorage = {
  async initAsync(): Promise<boolean> {
    return sqliteCache.init();
  },

  getAuthToken(): string | null {
    const raw = readRaw(AUTH_TOKEN_KEY);
    return raw && raw.trim() ? raw : null;
  },

  async getAuthTokenAsync(): Promise<string | null> {
    const fromSqlite = await sqliteCache.getAuthToken();
    if (fromSqlite) {
      writeRaw(AUTH_TOKEN_KEY, fromSqlite);
      return fromSqlite;
    }
    const fallback = this.getAuthToken();
    if (fallback) {
      void sqliteCache.setAuthToken(fallback);
    }
    return fallback;
  },

  setAuthToken(token: string | null): void {
    if (token && token.trim()) {
      writeRaw(AUTH_TOKEN_KEY, token);
    } else {
      removeRaw(AUTH_TOKEN_KEY);
    }
    void sqliteCache.setAuthToken(token);
  },

  loadSnapshot(): OfflineSnapshot | null {
    const raw = readRaw(SNAPSHOT_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as OfflineSnapshot;
      if (!parsed || typeof parsed !== "object" || !parsed.userId) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  },

  async loadSnapshotAsync(): Promise<OfflineSnapshot | null> {
    const fromSqlite = await sqliteCache.loadSnapshot();
    if (fromSqlite) {
      return fromSqlite;
    }
    const fallback = this.loadSnapshot();
    if (fallback) {
      void sqliteCache.saveSnapshot(fallback);
    }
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
      // Ignore serialization errors
    }
    void sqliteCache.saveSnapshot(compact);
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
    const fromSqlite = await sqliteCache.loadOutbox();
    if (fromSqlite.length > 0) {
      return fromSqlite;
    }
    const fallback = this.loadOutbox();
    if (fallback.length > 0) {
      void sqliteCache.saveOutbox(fallback);
    }
    return fallback;
  },

  saveOutbox(items: OfflineQueueItem[]): void {
    try {
      writeRaw(OUTBOX_KEY, JSON.stringify(items));
    } catch {
      // Ignore serialization errors
    }
    void sqliteCache.saveOutbox(items);
  },

  async searchMessages(
    query: string,
    opts?: { conversationId?: string; limit?: number }
  ): Promise<OfflineMessageSearchHit[]> {
    const clean = query.trim().toLowerCase();
    if (!clean) return [];

    const sqliteHits = await sqliteCache.searchMessages(query, opts);
    if (sqliteHits.length > 0) return sqliteHits;

    // Fallback over localStorage snapshot when SQLite isn't active or populated yet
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
    removeRaw(AUTH_TOKEN_KEY);
    void sqliteCache.clearAll();
  },
};
