import { Platform } from "react-native";
import {
  AppearanceMode,
  AuthResponse,
  BlockedUser,
  Conversation,
  DiscoverContact,
  IceServerConfig,
  Message,
  MessagesPageResponse,
  PendingConnectionRequest,
  RequestOtpResponse,
  UsernameCheckResponse,
  UserProfile,
  UserSession,
  VerifyRegisterOtpResponse,
} from "../types";
import { COOKIE_KEYS, cookies } from "./cookies";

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

export function resolveWsUrl(token?: string | null): string {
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

  if (token) {
    const sep = base.includes("?") ? "&" : "?";
    return `${base}${sep}token=${encodeURIComponent(token)}`;
  }
  return base;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

let onUnauthorizedCallback: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorizedCallback = handler;
}

async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null; timeoutMs?: number } = {}
): Promise<T> {
  const baseUrl = resolveApiBaseUrl();
  const token = options.token ?? cookies.get(COOKIE_KEYS.authToken);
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
    const response = await fetch(`${baseUrl}${path}`, {
      ...fetchOptions,
      headers,
      credentials: "include",
      signal: controller?.signal ?? fetchOptions.signal,
    });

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
        response.status
      );
    }

    return body as T;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const apiService = {
  requestOtp(payload: {
    countryCode: string;
    phone: string;
    mode: "login" | "register";
  }) {
    return apiFetch<RequestOtpResponse>("/api/auth/request-otp", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  loginWithOtp(payload: {
    countryCode: string;
    phone: string;
    code: string;
  }) {
    return apiFetch<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  verifyRegisterOtp(payload: {
    countryCode: string;
    phone: string;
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

  toggleContact(userId: string) {
    return apiFetch<{ added: boolean }>(
      `/api/contacts/${encodeURIComponent(userId)}/toggle`,
      { method: "POST" }
    );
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
    text: string,
    clientMsgId?: string
  ): Promise<Message> {
    const res = await apiFetch<{ message: Message }>(
      `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: "POST",
        body: JSON.stringify({ text, clientMsgId }),
      }
    );
    return res.message;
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
};
