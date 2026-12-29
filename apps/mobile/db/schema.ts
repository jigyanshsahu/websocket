import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const cacheMeta = sqliteTable("cache_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const conversations = sqliteTable("conversations", {
  id: text("id").primaryKey(),
  peerId: text("peer_id"),
  name: text("name").notNull(),
  username: text("username").notNull(),
  avatar: text("avatar").notNull().default(""),
  lastMessage: text("last_message").notNull().default(""),
  timestamp: text("timestamp").notNull().default(""),
  unread: integer("unread", { mode: "boolean" }).notNull().default(false),
  unreadCount: integer("unread_count").notNull().default(0),
  unreadAccent: text("unread_accent"),
  online: integer("online", { mode: "boolean" }).notNull().default(false),
  lastSeen: text("last_seen"),
  isTyping: integer("is_typing", { mode: "boolean" }).notNull().default(false),
  isBlockedByMe: integer("is_blocked_by_me", { mode: "boolean" })
    .notNull()
    .default(false),
  isBlockedByPeer: integer("is_blocked_by_peer", { mode: "boolean" })
    .notNull()
    .default(false),
  hasMore: integer("has_more", { mode: "boolean" }).notNull().default(false),
  nextCursor: text("next_cursor"),
  extraJson: text("extra_json"),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const messages = sqliteTable(
  "messages",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id").notNull(),
    senderId: text("sender_id").notNull(),
    clientMsgId: text("client_msg_id"),
    text: text("text").notNull(),
    timestamp: text("timestamp").notNull(),
    createdAt: text("created_at"),
    isOwn: integer("is_own", { mode: "boolean" }).notNull().default(false),
    status: text("status"),
    errorMessage: text("error_message"),
    extraJson: text("extra_json"),
    seq: integer("seq").notNull(),
  },
  (table) => [
    index("idx_messages_conv_seq").on(table.conversationId, table.seq),
  ]
);

export const discoverContacts = sqliteTable("discover_contacts", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  username: text("username").notNull(),
  bio: text("bio").notNull().default(""),
  avatar: text("avatar").notNull().default(""),
  added: integer("added", { mode: "boolean" }).notNull().default(false),
  connectionStatus: text("connection_status"),
  pendingRequestId: text("pending_request_id"),
  online: integer("online", { mode: "boolean" }).notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const connectionRequests = sqliteTable("connection_requests", {
  id: text("id").primaryKey(),
  direction: text("direction").notNull(),
  requesterId: text("requester_id").notNull(),
  recipientId: text("recipient_id").notNull(),
  status: text("status").notNull(),
  createdAt: text("created_at").notNull(),
  peerJson: text("peer_json").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const outboxQueue = sqliteTable("outbox_queue", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  payloadJson: text("payload_json").notNull(),
  createdAt: text("created_at").notNull(),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  seq: integer("seq").notNull(),
});

export const messageSearchTokens = sqliteTable(
  "message_search_tokens",
  {
    token: text("token").notNull(),
    messageId: text("message_id").notNull(),
    conversationId: text("conversation_id").notNull(),
    seq: integer("seq").notNull(),
  },
  (table) => [
    index("idx_search_tokens_token").on(table.token),
    index("idx_search_tokens_msg").on(table.messageId),
  ]
);

export type CacheMetaRow = typeof cacheMeta.$inferSelect;
export type ConversationRow = typeof conversations.$inferSelect;
export type MessageRow = typeof messages.$inferSelect;
export type DiscoverContactRow = typeof discoverContacts.$inferSelect;
export type ConnectionRequestRow = typeof connectionRequests.$inferSelect;
export type OutboxQueueRow = typeof outboxQueue.$inferSelect;
