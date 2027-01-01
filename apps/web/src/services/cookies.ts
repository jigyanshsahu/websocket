export interface CookieOptions {
  maxAgeSeconds?: number;
  path?: string;
  sameSite?: "Lax" | "Strict" | "None";
}

const isDom = () => typeof document !== "undefined";

export const cookies = {
  get(name: string): string | null {
    if (!isDom()) return null;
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
    if (!isDom()) return;
    const {
      maxAgeSeconds = 60 * 60 * 24 * 30,
      path = "/",
      sameSite = "Lax",
    } = options;
    const isSecure =
      typeof window !== "undefined" && window.location?.protocol === "https:";
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(
      value
    )}; Max-Age=${maxAgeSeconds}; Path=${path}; SameSite=${sameSite}${
      isSecure ? "; Secure" : ""
    }`;
  },

  remove(name: string, path = "/"): void {
    if (!isDom()) return;
    const isSecure =
      typeof window !== "undefined" && window.location?.protocol === "https:";
    document.cookie = `${encodeURIComponent(
      name
    )}=; Max-Age=0; Path=${path}; SameSite=Lax${isSecure ? "; Secure" : ""}`;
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
