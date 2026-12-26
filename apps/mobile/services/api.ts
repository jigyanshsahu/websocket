import { Platform } from "react-native";
import {
  CURRENT_USER,
  INITIAL_CONVERSATIONS,
  INITIAL_DISCOVER_CONTACTS,
} from "../constants/mockData";
import {
  AuthResponse,
  Conversation,
  DiscoverContact,
  RequestOtpResponse,
  UsernameCheckResponse,
  UserProfile,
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

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const baseUrl = resolveApiBaseUrl();
  const token = options.token ?? cookies.get(COOKIE_KEYS.authToken);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(
      typeof body?.error === "string"
        ? body.error
        : `Request failed (${response.status})`,
      response.status
    );
  }

  return body as T;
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
    return apiFetch<{ user: UserProfile }>("/api/auth/me", { token });
  },

  updateMe(patch: { name?: string; username?: string; bio?: string }) {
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

  async fetchProfile(): Promise<UserProfile> {
    try {
      const { user } = await this.getMe();
      return user;
    } catch {
      return CURRENT_USER;
    }
  },

  async fetchConversations(): Promise<Conversation[]> {
    return Promise.resolve(INITIAL_CONVERSATIONS);
  },

  async fetchDiscoverContacts(): Promise<DiscoverContact[]> {
    return Promise.resolve(INITIAL_DISCOVER_CONTACTS);
  },
};
