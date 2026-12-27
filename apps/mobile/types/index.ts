export type MessageStatus = "sent" | "delivered" | "read";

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
  unreadAccent?: "secondary" | "tertiary";
  online: boolean;
  lastSeen?: string;
  isTyping?: boolean;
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

export interface UserProfile {
  id: string;
  phone?: string;
  name: string;
  username: string;
  bio: string;
  avatar: string;
  verifiedDevices: number;
  passcodeLabel: string;
  blockedCount: number;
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
  blockedUsersCount: number;
  activeDevicesCount: number;
  e2eeVerified: boolean;
}
