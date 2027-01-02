import { Platform } from "react-native";
import {
  AppearanceMode,
  AuthResponse,
  BlockedUser,
  Conversation,
  DeviceKeyInfo,
  DiscoverContact,
  E2eeKeyEnvelope,
  IceServerConfig,
  KeyBackupRecord,
  Message,
  MessageReaction,
  MessagesPageResponse,
  OneTimePreKeyUpload,
  PendingConnectionRequest,
  PreKeyBundleInfo,
  RequestOtpResponse,
  SignedPreKeyUpload,
  UsernameCheckResponse,
  UserProfile,
  UserSession,
  VerifyRegisterOtpResponse,
} from "../types";
import { COOKIE_KEYS, cookies } from "./cookies";
import { networkMonitor } from "./network";
import { offlineStorage } from "./offlineStorage";

function resolveApiBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl) return envUrl.replace(/\/$/, "");

  if (Platform.OS === "web" && typeof window !== "undefined") {
    if (!__DEV__) {
      // Production Docker build uses Nginx reverse proxy at same origin (/api/*)
      return "";
    }
    return `${window.location.protocol}//${window.location.hostname}:3000`;
  }

  if (Platform.OS === "android") {
    return "http://10.0.2.2:3000";
  }

  return "http://localhost:3000";
}

export function resolveWsUrl(): string {
  const envWs = process.env.EXPO_PUBLIC_WS_URL;
  let base: string;

  if (envWs) {
    base = envWs.replace(/\/$/, "");
  } else if (Platform.OS === "web" && typeof window !== "undefined") {
    const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
    if (!__DEV__) {
      base = `${wsProto}//${window.location.host}/ws`;
    } else {
      base = `${wsProto}//${window.location.hostname}:3000/ws`;
    }
  } else if (Platform.OS === "android") {
    base = "ws://10.0.2.2:3000/ws";
  } else {
    base = "ws://localhost:3000/ws";
  }

  return base;
}

export class ApiError extends Error {
  status: number;
  isNetworkError: boolean;
  constructor(message: string, status: number, isNetworkError = false) {
    super(message);
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

export function isTransientOfflineError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return (
      err.isNetworkError ||
      err.status === 0 ||
      err.status === 502 ||
      err.status === 503 ||
      err.status === 504
    );
  }
  return err instanceof TypeError;
}

let onUnauthorizedCallback: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorizedCallback = handler;
}

async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null; timeoutMs?: number } = {}
): Promise<T> {
  if (!networkMonitor.isOnline()) {
    throw new ApiError("You are offline", 0, true);
  }

  const baseUrl = resolveApiBaseUrl();
  const token =
    options.token ??
    cookies.get(COOKIE_KEYS.authToken) ??
    offlineStorage.getAuthToken();
  const { timeoutMs = 8000, token: _token, ...fetchOptions } = options;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(fetchOptions.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller =
    typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer =
    controller && timeoutMs > 0
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;

  try {
    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        ...fetchOptions,
        headers,
        credentials: "include",
        signal: controller?.signal ?? fetchOptions.signal,
      });
    } catch {
      networkMonitor.setOnline(false);
      throw new ApiError("Network unavailable", 0, true);
    }

    networkMonitor.setOnline(true);

    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (
        response.status === 401 &&
        onUnauthorizedCallback &&
        !path.startsWith("/api/auth/login") &&
        !path.startsWith("/api/auth/register") &&
        !path.startsWith("/api/auth/request-otp")
      ) {
        onUnauthorizedCallback();
      }
      throw new ApiError(
        typeof body?.error === "string"
          ? body.error
          : `Request failed (${response.status})`,
        response.status,
        response.status >= 502 && response.status <= 504
      );
    }

    return body as T;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const apiService = {
  requestOtp(payload: {
    countryCode?: string;
    phone?: string;
    email?: string;
    mode: "login" | "register";
  }) {
    return apiFetch<RequestOtpResponse>("/api/auth/request-otp", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  loginWithOtp(payload: {
    countryCode?: string;
    phone?: string;
    email?: string;
    code: string;
  }) {
    return apiFetch<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  verifyRegisterOtp(payload: {
    countryCode?: string;
    phone?: string;
    email?: string;
    code: string;
  }) {
    return apiFetch<VerifyRegisterOtpResponse>("/api/auth/register/verify-otp", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  checkUsername(username: string) {
    return apiFetch<UsernameCheckResponse>(
      `/api/auth/check-username?username=${encodeURIComponent(username)}`
    );
  },

  completeRegistration(payload: {
    registrationToken: string;
    fullName: string;
    username: string;
  }) {
    return apiFetch<AuthResponse>("/api/auth/register/complete", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  getMe(token?: string | null) {
    return apiFetch<{ user: UserProfile }>("/api/auth/me", {
      token,
      timeoutMs: 4000,
    });
  },

  updateMe(patch: {
    name?: string;
    username?: string;
    bio?: string;
    avatar?: string;
    appearance?: AppearanceMode;
    readReceipts?: boolean;
    messagePreviews?: boolean;
  }) {
    return apiFetch<{ user: UserProfile }>("/api/auth/me", {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  },

  uploadAvatar(file: Blob, mimeType?: string) {
    const contentType = mimeType || file.type || "image/jpeg";
    return apiFetch<{ user: UserProfile; avatarUrl: string }>(
      "/api/auth/me/avatar",
      {
        method: "POST",
        headers: { "Content-Type": contentType },
        body: file,
        timeoutMs: 25000,
      }
    );
  },

  deleteAvatar() {
    return apiFetch<{ user: UserProfile }>("/api/auth/me/avatar", {
      method: "DELETE",
    });
  },

  logout() {
    return apiFetch<{ ok: boolean }>("/api/auth/logout", {
      method: "POST",
    });
  },

  async fetchSessions(): Promise<UserSession[]> {
    const res = await apiFetch<{ sessions: UserSession[] }>(
      "/api/auth/sessions"
    );
    return res.sessions;
  },

  revokeSession(sessionId: string) {
    return apiFetch<{ ok: boolean }>(
      `/api/auth/sessions/${encodeURIComponent(sessionId)}`,
      { method: "DELETE" }
    );
  },

  revokeOtherSessions() {
    return apiFetch<{ ok: boolean; revokedCount: number }>(
      "/api/auth/sessions/revoke-others",
      { method: "POST" }
    );
  },

  async fetchBlockedUsers(): Promise<BlockedUser[]> {
    const res = await apiFetch<{ blockedUsers: BlockedUser[] }>(
      "/api/users/blocked"
    );
    return res.blockedUsers;
  },

  blockUser(userId: string) {
    return apiFetch<{ blocked: boolean; blockedCount: number }>(
      `/api/users/${encodeURIComponent(userId)}/block`,
      { method: "POST" }
    );
  },

  unblockUser(userId: string) {
    return apiFetch<{ blocked: boolean; blockedCount: number }>(
      `/api/users/${encodeURIComponent(userId)}/block`,
      { method: "DELETE" }
    );
  },

  async fetchConversations(): Promise<Conversation[]> {
    const res = await apiFetch<{ conversations: Conversation[] }>(
      "/api/conversations"
    );
    return res.conversations;
  },

  async fetchDiscoverContacts(query = ""): Promise<DiscoverContact[]> {
    const qs = query ? `?q=${encodeURIComponent(query)}` : "";
    const res = await apiFetch<{ contacts: DiscoverContact[] }>(
      `/api/users/discover${qs}`
    );
    return res.contacts;
  },

  fetchPendingConnections() {
    return apiFetch<{
      incoming: PendingConnectionRequest[];
      outgoing: PendingConnectionRequest[];
    }>("/api/connections/pending");
  },

  sendConnectionRequest(
    target: string | { targetUserId?: string; username?: string }
  ) {
    const body =
      typeof target === "string" ? { targetUserId: target } : target;
    return apiFetch<{
      status: string;
      created?: boolean;
      request?: { id: string; requesterId: string; recipientId: string };
      conversation?: Conversation | null;
    }>("/api/connections/request", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  cancelConnectionRequest(requestId: string) {
    return apiFetch<{
      status: string;
      requestId: string;
      requesterId: string;
      recipientId: string;
    }>(`/api/connections/${encodeURIComponent(requestId)}`, {
      method: "DELETE",
    });
  },

  respondToConnectionRequest(
    requestId: string,
    action: "accept" | "decline"
  ) {
    return apiFetch<{
      status: string;
      requestId: string;
      requesterId: string;
      recipientId: string;
      conversation?: Conversation | null;
    }>(`/api/connections/${encodeURIComponent(requestId)}/respond`, {
      method: "POST",
      body: JSON.stringify({ action }),
    });
  },

  async fetchIceConfig(): Promise<IceServerConfig[]> {
    const res = await apiFetch<{ iceServers: IceServerConfig[] }>(
      "/api/webrtc/ice-config"
    );
    return res.iceServers;
  },

  async createDirectConversation(targetUserId: string): Promise<Conversation> {
    const res = await apiFetch<{ conversation: Conversation }>(
      "/api/conversations/direct",
      {
        method: "POST",
        body: JSON.stringify({ targetUserId }),
      }
    );
    return res.conversation;
  },

  async createGroupConversation(payload: {
    title: string;
    description?: string;
    avatar?: string;
    memberIds: string[];
  }): Promise<Conversation> {
    const res = await apiFetch<{ conversation: Conversation }>(
      "/api/conversations/group",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
    return res.conversation;
  },

  async updateGroupMetadata(
    conversationId: string,
    payload: { title?: string; description?: string; avatar?: string }
  ): Promise<Conversation> {
    const res = await apiFetch<{ conversation: Conversation }>(
      `/api/conversations/${encodeURIComponent(conversationId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
    return res.conversation;
  },

  async addGroupMembers(
    conversationId: string,
    memberIds: string[]
  ): Promise<{ conversation: Conversation; addedIds: string[] }> {
    return apiFetch<{ conversation: Conversation; addedIds: string[] }>(
      `/api/conversations/${encodeURIComponent(conversationId)}/members`,
      {
        method: "POST",
        body: JSON.stringify({ memberIds }),
      }
    );
  },

  async updateGroupMemberRole(
    conversationId: string,
    userId: string,
    role: "admin" | "member"
  ): Promise<Conversation> {
    const res = await apiFetch<{ conversation: Conversation }>(
      `/api/conversations/${encodeURIComponent(
        conversationId
      )}/members/${encodeURIComponent(userId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ role }),
      }
    );
    return res.conversation;
  },

  removeGroupMember(conversationId: string, userId: string) {
    return apiFetch<{
      ok: boolean;
      deleted: boolean;
      removedUserId?: string;
    }>(
      `/api/conversations/${encodeURIComponent(
        conversationId
      )}/members/${encodeURIComponent(userId)}`,
      { method: "DELETE" }
    );
  },

  leaveGroupConversation(conversationId: string) {
    return apiFetch<{ ok: boolean; deleted: boolean }>(
      `/api/conversations/${encodeURIComponent(conversationId)}/leave`,
      { method: "POST" }
    );
  },

  publishGroupSenderKeys(
    conversationId: string,
    payload: {
      senderSessionId: string;
      epoch: number;
      keyId: number;
      distributions: Array<{
        recipientUserId: string;
        recipientSessionId: string;
        envelope: Record<string, unknown>;
      }>;
    }
  ) {
    return apiFetch<{ ok: boolean; stored: number }>(
      `/api/conversations/${encodeURIComponent(conversationId)}/sender-keys`,
      {
        method: "PUT",
        body: JSON.stringify(payload),
      }
    );
  },

  fetchGroupSenderKeys(conversationId: string, sessionId?: string) {
    const qs = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : "";
    return apiFetch<{
      epoch: number;
      distributions: Array<{
        id: string;
        conversationId: string;
        senderUserId: string;
        senderSessionId: string;
        recipientSessionId: string;
        epoch: number;
        keyId: number;
        envelope: Record<string, unknown>;
        createdAt: string;
      }>;
    }>(
      `/api/conversations/${encodeURIComponent(
        conversationId
      )}/sender-keys${qs}`
    );
  },

  async fetchMessages(
    conversationId: string,
    opts?: { before?: string | null; limit?: number }
  ): Promise<MessagesPageResponse> {
    const params = new URLSearchParams();
    if (opts?.before) params.set("before", opts.before);
    if (opts?.limit) params.set("limit", String(opts.limit));
    const qs = params.toString() ? `?${params.toString()}` : "";
    return apiFetch<MessagesPageResponse>(
      `/api/conversations/${encodeURIComponent(conversationId)}/messages${qs}`
    );
  },

  async sendMessageHttp(
    conversationId: string,
    payload:
      | string
      | {
          text?: string;
          ciphertext?: string;
          nonce?: string;
          senderDeviceId?: string;
          keyEnvelopes?: Record<string, E2eeKeyEnvelope>;
          senderKeyId?: number;
          senderChainIter?: number;
          senderSignature?: string;
          replyToId?: string;
          attachmentMeta?: { objectKey: string; sizeBytes: number };
          clientMsgId?: string;
        },
    clientMsgId?: string
  ): Promise<Message> {
    const body =
      typeof payload === "string"
        ? { text: payload, clientMsgId }
        : { ...payload, clientMsgId: payload.clientMsgId ?? clientMsgId };
    const res = await apiFetch<{ message: Message }>(
      `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: "POST",
        body: JSON.stringify(body),
      }
    );
    return res.message;
  },

  async editMessageHttp(
    conversationId: string,
    messageId: string,
    payload: {
      text?: string;
      ciphertext?: string;
      nonce?: string;
      senderDeviceId?: string;
      keyEnvelopes?: Record<string, E2eeKeyEnvelope>;
      senderKeyId?: number;
      senderChainIter?: number;
      senderSignature?: string;
    }
  ): Promise<Message> {
    const res = await apiFetch<{ message: Message }>(
      `/api/conversations/${encodeURIComponent(
        conversationId
      )}/messages/${encodeURIComponent(messageId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
    return res.message;
  },

  async deleteMessageHttp(
    conversationId: string,
    messageId: string
  ): Promise<Message> {
    const res = await apiFetch<{ message: Message }>(
      `/api/conversations/${encodeURIComponent(
        conversationId
      )}/messages/${encodeURIComponent(messageId)}`,
      { method: "DELETE" }
    );
    return res.message;
  },

  toggleReactionHttp(
    conversationId: string,
    messageId: string,
    emoji: string,
    action?: "add" | "remove"
  ) {
    return apiFetch<{
      messageId: string;
      emoji: string;
      active: boolean;
      reactions: MessageReaction[];
    }>(
      `/api/conversations/${encodeURIComponent(
        conversationId
      )}/messages/${encodeURIComponent(messageId)}/reactions`,
      {
        method: "POST",
        body: JSON.stringify({ emoji, action }),
      }
    );
  },

  registerDeviceKey(
    publicKey: string,
    keyAlgorithm = "x25519",
    preKeys?: {
      identitySignKey?: string;
      signedPreKey?: SignedPreKeyUpload;
      oneTimePreKeys?: OneTimePreKeyUpload[];
    }
  ) {
    return apiFetch<{ deviceKey: DeviceKeyInfo }>("/api/keys/device", {
      method: "POST",
      body: JSON.stringify({
        publicKey,
        keyAlgorithm,
        ...(preKeys || {}),
      }),
    });
  },

  uploadPreKeyBundle(payload: {
    identitySignKey?: string;
    signedPreKey?: SignedPreKeyUpload;
    oneTimePreKeys: OneTimePreKeyUpload[];
  }) {
    return apiFetch<{ ok: boolean; availableOneTimePreKeys: number }>(
      "/api/keys/prekeys",
      {
        method: "PUT",
        body: JSON.stringify(payload),
      }
    );
  },

  getRemainingPreKeyCount() {
    return apiFetch<{ availableCount: number; hasSignedPreKey: boolean }>(
      "/api/keys/prekeys/count"
    );
  },

  async fetchUserPreKeyBundles(userId: string): Promise<PreKeyBundleInfo[]> {
    const res = await apiFetch<{ bundles: PreKeyBundleInfo[] }>(
      `/api/keys/bundle/${encodeURIComponent(userId)}`
    );
    return res.bundles;
  },

  async fetchUserDeviceKeys(userId: string): Promise<DeviceKeyInfo[]> {
    const res = await apiFetch<{ deviceKeys: DeviceKeyInfo[] }>(
      `/api/keys/user/${encodeURIComponent(userId)}`
    );
    return res.deviceKeys;
  },

  async fetchKeyBackup(): Promise<KeyBackupRecord | null> {
    try {
      const res = await apiFetch<{ backup: KeyBackupRecord }>("/api/keys/backup");
      return res.backup;
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }
  },

  saveKeyBackup(payload: {
    encryptedPrivateKeys: string;
    kdfSalt: string;
    kdfParams: { alg: string; iterations: number };
    version: number;
  }) {
    return apiFetch<{ backup: KeyBackupRecord }>("/api/keys/backup", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  presignMediaUpload(sizeBytes: number, mimeType: string) {
    return apiFetch<{
      storage: "s3" | "local";
      objectKey: string;
      uploadUrl: string;
      method: string;
      headers: Record<string, string>;
      expiresInSeconds: number;
    }>("/api/media/presign-upload", {
      method: "POST",
      body: JSON.stringify({ sizeBytes, mimeType }),
    });
  },

  presignMediaDownload(objectKey: string) {
    return apiFetch<{
      storage: "s3" | "local";
      objectKey: string;
      downloadUrl: string;
      expiresInSeconds: number;
    }>(`/api/media/presign-download?key=${encodeURIComponent(objectKey)}`);
  },

  markConversationRead(conversationId: string, sendReadReceipt: boolean) {
    return apiFetch<{ ok: boolean; updatedIds: string[] }>(
      `/api/conversations/${encodeURIComponent(conversationId)}/read`,
      {
        method: "POST",
        body: JSON.stringify({ sendReadReceipt }),
      }
    );
  },

  clearConversationMessages(conversationId: string) {
    return apiFetch<{ ok: boolean }>(
      `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: "DELETE",
      }
    );
  },

  getVapidPublicKey() {
    return apiFetch<{ enabled: boolean; publicKey: string }>(
      "/api/notifications/vapid-public-key"
    );
  },

  registerPushSubscription(payload: {
    platform: "web" | "ios" | "android";
    provider: "webpush" | "expo" | "fcm" | "apns";
    token: string;
    subscription?: PushSubscriptionJSON;
    deviceLabel?: string;
  }) {
    return apiFetch<{
      subscription: {
        id: string;
        platform: string;
        provider: string;
        deviceLabel: string;
        updatedAt: string;
      };
    }>("/api/notifications/subscribe", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  unregisterPushSubscription(token: string, provider?: string) {
    return apiFetch<{ revoked: number }>("/api/notifications/subscribe", {
      method: "DELETE",
      body: JSON.stringify({ token, provider }),
    });
  },

  fetchLinkPreview(url: string) {
    return apiFetch<{
      preview: {
        url: string;
        domain: string;
        siteName: string;
        title: string;
        description: string;
      };
    }>(`/api/links/preview?url=${encodeURIComponent(url)}`, {
      timeoutMs: 5000,
    });
  },
};
