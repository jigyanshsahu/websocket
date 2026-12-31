export type MessageStatus =
  | "pending"
  | "sending"
  | "sent"
  | "delivered"
  | "read"
  | "failed";

export interface E2eeKeyEnvelope {
  v?: 1 | 2;
  ephPub: string;
  nonce: string;
  wrappedCek: string;
  senderIdentityKey?: string;
  spkId?: number;
  opkId?: number;
  dhPub?: string;
  pn?: number;
  n?: number;
}

export interface SignedPreKeyUpload {
  keyId: number;
  publicKey: string;
  signature: string;
}

export interface OneTimePreKeyUpload {
  keyId: number;
  publicKey: string;
}

export interface PreKeyBundleInfo {
  deviceKeyId: string;
  userId: string;
  sessionId: string;
  identityKey: string;
  identitySignKey: string | null;
  signedPreKey: SignedPreKeyUpload | null;
  oneTimePreKey: OneTimePreKeyUpload | null;
}

export interface DeviceKeyInfo {
  id: string;
  userId: string;
  sessionId: string;
  publicKey: string;
  identitySignKey?: string;
  signedPreKeyId?: number;
  signedPreKeyPub?: string;
  signedPreKeySig?: string;
  keyAlgorithm: string;
  createdAt: string;
}

export interface KeyBackupRecord {
  userId: string;
  encryptedPrivateKeys: string;
  kdfSalt: string;
  kdfParams: { alg?: string; iterations?: number };
  version: number;
  updatedAt: string;
}

export interface MessageAttachment {
  objectKey: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  fileKey: string;
  fileNonce: string;
  localUri?: string;
  durationMs?: number;
  waveform?: number[];
}

export interface LinkPreview {
  url: string;
  domain: string;
  siteName: string;
  title: string;
  description: string;
}

export interface OfflineMessageSearchHit {
  messageId: string;
  conversationId: string;
  conversationName: string;
  isGroup?: boolean;
  senderName?: string;
  isOwn: boolean;
  text: string;
  timestamp: string;
  createdAt?: string;
}

export interface MessageReaction {
  emoji: string;
  count: number;
  reactedByMe: boolean;
  userIds?: string[];
}

export interface ReplyPreview {
  id: string;
  senderId: string;
  isOwn: boolean;
  text: string;
  ciphertext?: string;
  nonce?: string;
  senderDeviceId?: string;
  keyEnvelopes?: Record<string, E2eeKeyEnvelope>;
  deletedAt?: string;
}

export type GroupMemberRole = "admin" | "member";

export interface GroupMember {
  id: string;
  name: string;
  username: string;
  avatar: string;
  role: GroupMemberRole;
  online: boolean;
}

export interface GroupSenderKeyEnvelope {
  ciphertext: string;
  nonce: string;
  senderDeviceId: string;
  keyEnvelope: E2eeKeyEnvelope;
}

export interface GroupSenderKeyDistributionRecord {
  id?: string;
  conversationId: string;
  senderUserId: string;
  senderSessionId: string;
  recipientSessionId: string;
  epoch: number;
  keyId: number;
  envelope: GroupSenderKeyEnvelope | E2eeKeyEnvelope;
  createdAt?: string;
}

export interface Message {
  id: string;
  conversationId?: string;
  senderId: string;
  senderName?: string;
  senderUsername?: string;
  senderAvatar?: string;
  messageType?: "chat" | "system";
  clientMsgId?: string;
  text: string;
  ciphertext?: string;
  nonce?: string;
  senderDeviceId?: string;
  keyEnvelopes?: Record<string, E2eeKeyEnvelope>;
  senderKeyId?: number;
  senderChainIter?: number;
  senderSignature?: string;
  e2eeLocked?: boolean;
  replyToId?: string;
  replyTo?: ReplyPreview;
  attachment?: MessageAttachment;
  attachmentMeta?: { objectKey: string; sizeBytes: number };
  linkPreview?: LinkPreview;
  reactions?: MessageReaction[];
  timestamp: string;
  createdAt?: string;
  editedAt?: string;
  deletedAt?: string;
  isOwn: boolean;
  status?: MessageStatus;
  errorMessage?: string;
}

export interface Conversation {
  id: string;
  peerId?: string;
  isGroup?: boolean;
  name: string;
  username: string;
  description?: string;
  avatar: string;
  memberCount?: number;
  onlineCount?: number;
  myRole?: GroupMemberRole;
  senderKeyEpoch?: number;
  members?: GroupMember[];
  lastMessage: string;
  latestEnvelope?: {
    id: string;
    senderId: string;
    ciphertext: string;
    nonce: string;
    senderDeviceId?: string;
    keyEnvelopes?: Record<string, E2eeKeyEnvelope>;
    senderKeyId?: number;
    senderChainIter?: number;
    senderSignature?: string;
    isGroup?: boolean;
  };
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
  linkPreviews: boolean;
  appearance: AppearanceMode;
}

export type KryptDesktopDeepLink =
  | { kind: "connect"; username: string }
  | { kind: "chat"; conversationId: string }
  | { kind: "discover" }
  | { kind: "settings" };

export interface KryptDesktopBridge {
  isDesktop: true;
  platform: string;
  setUnreadCount: (count: number) => void;
  focusWindow: () => void;
  openExternal: (url: string) => Promise<boolean>;
  consumePendingDeepLink: () => Promise<KryptDesktopDeepLink | null>;
  onDeepLink: (
    listener: (payload: KryptDesktopDeepLink) => void
  ) => () => void;
}

declare global {
  interface Window {
    kryptDesktop?: KryptDesktopBridge;
  }
}
