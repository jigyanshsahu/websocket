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

export type ConnectionStatus =
  | "none"
  | "outgoing_pending"
  | "incoming_pending"
  | "connected";

export interface DiscoverContact {
  id: string;
  name: string;
  username: string;
  bio: string;
  avatar: string;
  added: boolean;
  connectionStatus?: ConnectionStatus;
  pendingRequestId?: string;
  online?: boolean;
}

export interface PendingConnectionRequest {
  id: string;
  requesterId: string;
  recipientId: string;
  status: string;
  createdAt: string;
  peer: {
    id: string;
    name: string;
    username: string;
    bio: string;
    avatar: string;
    online: boolean;
  };
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export type FileTransferStatus =
  | "offering"
  | "pending_accept"
  | "connecting"
  | "transferring"
  | "completed"
  | "rejected"
  | "cancelled"
  | "failed";

export interface FileTransferItem {
  transferId: string;
  conversationId: string;
  peerId: string;
  direction: "send" | "receive";
  name: string;
  size: number;
  mimeType: string;
  bytesTransferred: number;
  speedBytesPerSec: number;
  status: FileTransferStatus;
  errorMessage?: string;
  downloadUrl?: string;
  savedToDisk?: boolean;
  createdAt: string;
}

export type CallMode = "audio" | "video";

export type CallStatus =
  | "idle"
  | "outgoing"
  | "incoming"
  | "connecting"
  | "connected";

export interface ActiveCallState {
  callId: string;
  conversationId: string;
  peerId: string;
  peerName: string;
  peerUsername: string;
  peerAvatar: string;
  mode: CallMode;
  status: CallStatus;
  muted: boolean;
  cameraEnabled: boolean;
  p2pDataReady: boolean;
  startedAt?: number;
  errorMessage?: string;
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
