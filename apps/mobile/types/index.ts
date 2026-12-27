export type MessageStatus = "sending" | "sent" | "delivered" | "read" | "failed";

export interface Message {
  id: string;
  conversationId?: string;
  senderId: string;
  clientMsgId?: string;
  text: string;
  timestamp: string;
  createdAt?: string;
  isOwn: boolean;
  status?: MessageStatus;
  errorMessage?: string;
}

export interface Conversation {
  id: string;
  peerId?: string;
  name: string;
  username: string;
  avatar: string;
  lastMessage: string;
  timestamp: string;
  unread: boolean;
  unreadCount?: number;
  unreadAccent?: "secondary" | "tertiary";
  online: boolean;
  lastSeen?: string;
  isTyping?: boolean;
  isBlockedByMe?: boolean;
  isBlockedByPeer?: boolean;
}

export interface DiscoverContact {
  id: string;
  name: string;
  username: string;
  bio: string;
  avatar: string;
  added: boolean;
  online?: boolean;
}

export interface UserSettingsPayload {
  appearance: AppearanceMode;
  readReceipts: boolean;
  messagePreviews: boolean;
}

export interface UserProfile {
  id: string;
  phone?: string;
  name: string;
  username: string;
  bio: string;
  avatar: string;
  blockedCount: number;
  activeSessionsCount: number;
  settings?: UserSettingsPayload;
}

export interface UserSession {
  id: string;
  deviceLabel: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  isCurrent: boolean;
}

export interface BlockedUser {
  id: string;
  name: string;
  username: string;
  avatar: string;
  blockedAt: string;
}

export interface MessagesPageResponse {
  messages: Message[];
  hasMore: boolean;
  nextCursor: string | null;
}

export interface RequestOtpResponse {
  sent: boolean;
  phone: string;
  expiresInSeconds: number;
  demoCode?: string;
}

export interface AuthResponse {
  user: UserProfile;
  token: string;
}

export interface VerifyRegisterOtpResponse {
  verified: boolean;
  phone: string;
  registrationToken: string;
}

export interface UsernameCheckResponse {
  available: boolean;
  username: string;
  reason?: string;
}

export interface CountryCode {
  code: string;
  country: string;
  label: string;
}

export type AppearanceMode = "light" | "dark";

export interface AppSettings {
  readReceipts: boolean;
  messagePreviews: boolean;
  appearance: AppearanceMode;
}
