import { Platform } from "react-native";
import { drizzle, type SqliteRemoteDatabase } from "drizzle-orm/sqlite-proxy";
import * as SQLite from "expo-sqlite";
import type { SQLiteBindParams } from "expo-sqlite";
import * as schema from "./schema";

const DB_NAME = "krypt_cache.db";

export type AppOrmDb = SqliteRemoteDatabase<typeof schema>;

let ormInitPromise: Promise<AppOrmDb | null> | null = null;
let rawSqliteInstance: SQLite.SQLiteDatabase | null = null;
let fts5Supported = false;
let writeChain: Promise<void> = Promise.resolve();

export function isSqliteFts5Supported(): boolean {
  return fts5Supported;
}

export async function getRawSqliteDb(): Promise<SQLite.SQLiteDatabase | null> {
  await getOrmDb();
  return rawSqliteInstance;
}

export function enqueueDbWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = writeChain.then(task, task);
  writeChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

const SCHEMA_DDL = `
  CREATE TABLE IF NOT EXISTS cache_meta (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY NOT NULL,
    peer_id TEXT,
    name TEXT NOT NULL,
    username TEXT NOT NULL,
    avatar TEXT NOT NULL DEFAULT '',
    last_message TEXT NOT NULL DEFAULT '',
    timestamp TEXT NOT NULL DEFAULT '',
    unread INTEGER NOT NULL DEFAULT 0,
    unread_count INTEGER NOT NULL DEFAULT 0,
    unread_accent TEXT,
    online INTEGER NOT NULL DEFAULT 0,
    last_seen TEXT,
    is_typing INTEGER NOT NULL DEFAULT 0,
    is_blocked_by_me INTEGER NOT NULL DEFAULT 0,
    is_blocked_by_peer INTEGER NOT NULL DEFAULT 0,
    has_more INTEGER NOT NULL DEFAULT 0,
    next_cursor TEXT,
    extra_json TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY NOT NULL,
    conversation_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    client_msg_id TEXT,
    text TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    created_at TEXT,
    is_own INTEGER NOT NULL DEFAULT 0,
    status TEXT,
    error_message TEXT,
    extra_json TEXT,
    seq INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_messages_conv_seq
  ON messages (conversation_id, seq);

  CREATE TABLE IF NOT EXISTS discover_contacts (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    username TEXT NOT NULL,
    bio TEXT NOT NULL DEFAULT '',
    avatar TEXT NOT NULL DEFAULT '',
    added INTEGER NOT NULL DEFAULT 0,
    connection_status TEXT,
    pending_request_id TEXT,
    online INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS connection_requests (
    id TEXT PRIMARY KEY NOT NULL,
    direction TEXT NOT NULL,
    requester_id TEXT NOT NULL,
    recipient_id TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    peer_json TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS outbox_queue (
    id TEXT PRIMARY KEY NOT NULL,
    type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    seq INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS message_search_tokens (
    token TEXT NOT NULL,
    message_id TEXT NOT NULL,
    conversation_id TEXT NOT NULL,
    seq INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_search_tokens_token
  ON message_search_tokens (token);

  CREATE INDEX IF NOT EXISTS idx_search_tokens_msg
  ON message_search_tokens (message_id);
`;

function createAsyncOrmClient(sqliteDb: SQLite.SQLiteDatabase): AppOrmDb {
  return drizzle(
    async (sql, params, method) => {
      const bindParams = (params ?? []) as SQLiteBindParams;
      const stmt = await sqliteDb.prepareAsync(sql);
      try {
        if (method === "run") {
          await stmt.executeAsync(bindParams);
          return { rows: [] };
        }
        const rawRes = await stmt.executeForRawResultAsync(bindParams);
        if (method === "get") {
          const first = await rawRes.getFirstAsync();
          return { rows: first ?? (undefined as unknown as unknown[]) };
        }
        const all = await rawRes.getAllAsync();
        return { rows: all };
      } finally {
        await stmt.finalizeAsync();
      }
    },
    { schema }
  );
}

export async function getOrmDb(): Promise<AppOrmDb | null> {
  // Skip SQLite during static web SSR where window/workers do not exist
  if (Platform.OS === "web" && typeof window === "undefined") {
    return null;
  }

  if (!ormInitPromise) {
    ormInitPromise = (async () => {
      try {
        const sqliteDb = await SQLite.openDatabaseAsync(DB_NAME);
        try {
          if (Platform.OS !== "web") {
            await sqliteDb.execAsync("PRAGMA journal_mode = WAL;");
          }
        } catch {
          // Ignore pragma errors on unsupported VFS
        }
        await sqliteDb.execAsync(SCHEMA_DDL);
        try {
          await sqliteDb.execAsync(
            "ALTER TABLE messages ADD COLUMN extra_json TEXT;"
          );
        } catch {
          // Column already exists
        }
        try {
          await sqliteDb.execAsync(
            "ALTER TABLE conversations ADD COLUMN extra_json TEXT;"
          );
        } catch {
          // Column already exists
        }
        try {
          await sqliteDb.execAsync(
            "CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(message_id UNINDEXED, conversation_id UNINDEXED, body);"
          );
          fts5Supported = true;
        } catch {
          // Expo Web wa-sqlite.wasm does not include FTS5; falls back to message_search_tokens + LIKE
          fts5Supported = false;
        }
        rawSqliteInstance = sqliteDb;
        return createAsyncOrmClient(sqliteDb);
      } catch {
        ormInitPromise = null;
        return null;
      }
    })();
  }

  return ormInitPromise;
}
