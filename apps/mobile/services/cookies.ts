import { Platform } from "react-native";

export interface CookieOptions {
  maxAgeSeconds?: number;
  path?: string;
  sameSite?: "Lax" | "Strict" | "None";
}

// Fallback in-memory jar for React Native iOS/Android where document.cookie is absent
const memoryJar = new Map<string, string>();

const isWebDomAvailable = () =>
  Platform.OS === "web" && typeof document !== "undefined";

export const cookies = {
  get(name: string): string | null {
    if (!isWebDomAvailable()) {
      return memoryJar.get(name) ?? null;
    }

    const prefix = `${encodeURIComponent(name)}=`;
    const parts = document.cookie ? document.cookie.split("; ") : [];
    for (const part of parts) {
      if (part.startsWith(prefix)) {
        try {
          return decodeURIComponent(part.slice(prefix.length));
        } catch {
          return part.slice(prefix.length);
        }
      }
    }
    return null;
  },

  set(name: string, value: string, options: CookieOptions = {}): void {
    const {
      maxAgeSeconds = 60 * 60 * 24 * 30, // 30 days default
      path = "/",
      sameSite = "Lax",
    } = options;

    if (!isWebDomAvailable()) {
      memoryJar.set(name, value);
      return;
    }

    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(
      value
    )}; Max-Age=${maxAgeSeconds}; Path=${path}; SameSite=${sameSite}`;
  },

  remove(name: string, path = "/"): void {
    if (!isWebDomAvailable()) {
      memoryJar.delete(name);
      return;
    }

    document.cookie = `${encodeURIComponent(
      name
    )}=; Max-Age=0; Path=${path}; SameSite=Lax`;
  },

  getAll(): Record<string, string> {
    if (!isWebDomAvailable()) {
      return Object.fromEntries(memoryJar.entries());
    }

    const result: Record<string, string> = {};
    const parts = document.cookie ? document.cookie.split("; ") : [];
    for (const part of parts) {
      const idx = part.indexOf("=");
      if (idx > 0) {
        const key = decodeURIComponent(part.slice(0, idx));
        const val = decodeURIComponent(part.slice(idx + 1));
        result[key] = val;
      }
    }
    return result;
  },
};

export const COOKIE_KEYS = {
  consent: "krypt_cookie_consent",
  authToken: "krypt_auth_token",
  appearance: "krypt_appearance",
  readReceipts: "krypt_read_receipts",
  messagePreviews: "krypt_message_previews",
  linkPreviews: "krypt_link_previews",
  browserNotifications: "krypt_browser_notifications",
  username: "krypt_username",
  displayName: "krypt_display_name",
  onboardingSlide: "krypt_onboarding_slide",
} as const;
