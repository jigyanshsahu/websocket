import { create } from "zustand";
import {
  COUNTRY_CODES,
  CURRENT_USER,
  INITIAL_CONVERSATIONS,
  INITIAL_DISCOVER_CONTACTS,
  INITIAL_MESSAGES,
  INITIAL_SETTINGS,
} from "../constants/mockData";
import { Colors, ThemePalette } from "../constants/theme";
import { apiService } from "../services/api";
import { COOKIE_KEYS, cookies } from "../services/cookies";
import {
  AppearanceMode,
  AppSettings,
  Conversation,
  CountryCode,
  DiscoverContact,
  Message,
  UserProfile,
} from "../types";

export type CookieConsent = "accepted" | "essential" | null;

interface AuthDraft {
  country: CountryCode;
  phoneNumber: string;
  otp: string[];
  fullName: string;
  username: string;
}

interface AppState {
  onboardingSlide: number;
  setOnboardingSlide: (slide: number) => void;

  authDraft: AuthDraft;
  setAuthCountry: (country: CountryCode) => void;
  setAuthPhone: (phone: string) => void;
  setAuthOtp: (otp: string[]) => void;
  setRegisterProfile: (fullName: string, username: string) => void;

  authToken: string | null;
  isAuthenticated: boolean;
  authLoading: boolean;
  authError: string | null;
  demoOtpHint: string | null;
  registrationToken: string | null;
  clearAuthFeedback: () => void;
  hydrateAuthSession: () => Promise<void>;
  requestOtp: (mode: "login" | "register", phoneOverride?: string) => Promise<boolean>;
  loginWithOtp: (phoneOverride?: string, otpOverride?: string[]) => Promise<boolean>;
  verifyRegisterStep1: (phoneOverride?: string, otpOverride?: string[]) => Promise<boolean>;
  completeRegistration: (fullName: string, username: string) => Promise<boolean>;
  logout: () => Promise<void>;

  profile: UserProfile;
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;

  conversations: Conversation[];
  messagesByChat: Record<string, Message[]>;
  sendMessage: (chatId: string, text: string) => void;
  clearChatMessages: (chatId: string) => void;
  markChatRead: (chatId: string) => void;
  ensureConversationForContact: (contact: DiscoverContact) => string;

  discoverContacts: DiscoverContact[];
  toggleAddContact: (contactId: string) => void;

  settings: AppSettings;
  toggleReadReceipts: () => void;
  toggleMessagePreviews: () => void;
  setAppearance: (mode: AppearanceMode) => void;

  cookieConsent: CookieConsent;
  hydrateFromCookies: () => void;
  setCookieConsent: (consent: Exclude<CookieConsent, null>) => void;
  resetCookies: () => void;
}

const MOCK_REPLIES = [
  "Got it! Let me take a quick look and follow right up.",
  "Sounds good to me — see you on the next draft.",
  "Love that idea ✨ Let's lock it in.",
  "Received and noted!",
];

export const useAppStore = create<AppState>((set, get) => ({
  onboardingSlide: 0,
  setOnboardingSlide: (slide) => {
    cookies.set(COOKIE_KEYS.onboardingSlide, String(slide));
    set({ onboardingSlide: slide });
  },

  authDraft: {
    country: COUNTRY_CODES[0],
    phoneNumber: "",
    otp: ["", "", "", "", "", ""],
    fullName: "",
    username: "claravance",
  },
  setAuthCountry: (country) =>
    set((state) => ({ authDraft: { ...state.authDraft, country } })),
  setAuthPhone: (phoneNumber) =>
    set((state) => ({ authDraft: { ...state.authDraft, phoneNumber } })),
  setAuthOtp: (otp) =>
    set((state) => ({ authDraft: { ...state.authDraft, otp } })),
  setRegisterProfile: (fullName, username) =>
    set((state) => {
      const nextName = fullName.trim() || state.profile.name;
      const nextHandle = username.trim() || state.profile.username;
      cookies.set(COOKIE_KEYS.displayName, nextName);
      cookies.set(COOKIE_KEYS.username, nextHandle);
      return {
        authDraft: { ...state.authDraft, fullName, username },
        profile: {
          ...state.profile,
          name: nextName,
          username: nextHandle,
        },
      };
    }),

  authToken: null,
  isAuthenticated: false,
  authLoading: false,
  authError: null,
  demoOtpHint: null,
  registrationToken: null,
  clearAuthFeedback: () => set({ authError: null, demoOtpHint: null }),

  hydrateAuthSession: async () => {
    const savedToken = cookies.get(COOKIE_KEYS.authToken);
    try {
      const { user } = await apiService.getMe(savedToken);
      cookies.set(COOKIE_KEYS.displayName, user.name);
      cookies.set(COOKIE_KEYS.username, user.username);
      set({
        isAuthenticated: true,
        authToken: savedToken,
        profile: { ...CURRENT_USER, ...user },
      });
    } catch {
      if (savedToken) {
        cookies.remove(COOKIE_KEYS.authToken);
      }
      set({ isAuthenticated: false, authToken: null });
    }
  },

  requestOtp: async (mode, phoneOverride) => {
    const { authDraft } = get();
    const phone = phoneOverride ?? authDraft.phoneNumber;
    set({ authLoading: true, authError: null });
    try {
      const res = await apiService.requestOtp({
        countryCode: authDraft.country.code,
        phone,
        mode,
      });
      set({
        authLoading: false,
        demoOtpHint: res.demoCode ?? null,
      });
      return true;
    } catch (err) {
      set({
        authLoading: false,
        authError:
          err instanceof Error ? err.message : "Failed to send verification code",
      });
      return false;
    }
  },

  loginWithOtp: async (phoneOverride, otpOverride) => {
    const { authDraft } = get();
    const phone = phoneOverride ?? authDraft.phoneNumber;
    const code = (otpOverride ?? authDraft.otp).join("");
    set({ authLoading: true, authError: null });
    try {
      const { user, token } = await apiService.loginWithOtp({
        countryCode: authDraft.country.code,
        phone,
        code,
      });
      cookies.set(COOKIE_KEYS.authToken, token);
      cookies.set(COOKIE_KEYS.displayName, user.name);
      cookies.set(COOKIE_KEYS.username, user.username);
      set({
        authLoading: false,
        isAuthenticated: true,
        authToken: token,
        demoOtpHint: null,
        profile: { ...CURRENT_USER, ...user },
      });
      return true;
    } catch (err) {
      set({
        authLoading: false,
        authError: err instanceof Error ? err.message : "Login failed",
      });
      return false;
    }
  },

  verifyRegisterStep1: async (phoneOverride, otpOverride) => {
    const { authDraft } = get();
    const phone = phoneOverride ?? authDraft.phoneNumber;
    const code = (otpOverride ?? authDraft.otp).join("");
    set({ authLoading: true, authError: null });
    try {
      const res = await apiService.verifyRegisterOtp({
        countryCode: authDraft.country.code,
        phone,
        code,
      });
      set({
        authLoading: false,
        registrationToken: res.registrationToken,
        demoOtpHint: null,
      });
      return true;
    } catch (err) {
      set({
        authLoading: false,
        authError:
          err instanceof Error ? err.message : "Code verification failed",
      });
      return false;
    }
  },

  completeRegistration: async (fullName, username) => {
    const { registrationToken } = get();
    if (!registrationToken) {
      set({
        authError: "Please complete phone verification in Step 1 first.",
      });
      return false;
    }
    set({ authLoading: true, authError: null });
    try {
      const { user, token } = await apiService.completeRegistration({
        registrationToken,
        fullName,
        username,
      });
      cookies.set(COOKIE_KEYS.authToken, token);
      cookies.set(COOKIE_KEYS.displayName, user.name);
      cookies.set(COOKIE_KEYS.username, user.username);
      set((state) => ({
        authLoading: false,
        isAuthenticated: true,
        authToken: token,
        registrationToken: null,
        authDraft: { ...state.authDraft, fullName, username },
        profile: { ...CURRENT_USER, ...user },
      }));
      return true;
    } catch (err) {
      set({
        authLoading: false,
        authError:
          err instanceof Error ? err.message : "Registration failed",
      });
      return false;
    }
  },

  logout: async () => {
    try {
      await apiService.logout();
    } catch {
      // Clear local session regardless of network state
    }
    cookies.remove(COOKIE_KEYS.authToken);
    set({
      isAuthenticated: false,
      authToken: null,
      registrationToken: null,
      demoOtpHint: null,
      authError: null,
    });
  },

  profile: CURRENT_USER,
  updateProfile: async (patch) => {
    const { isAuthenticated } = get();
    if (isAuthenticated) {
      try {
        const { user } = await apiService.updateMe({
          name: patch.name,
          username: patch.username,
          bio: patch.bio,
        });
        cookies.set(COOKIE_KEYS.displayName, user.name);
        cookies.set(COOKIE_KEYS.username, user.username);
        set((state) => ({ profile: { ...state.profile, ...user } }));
        return;
      } catch {
        // Fall through to local update if offline
      }
    }
    set((state) => {
      const nextProfile = { ...state.profile, ...patch };
      cookies.set(COOKIE_KEYS.displayName, nextProfile.name);
      cookies.set(COOKIE_KEYS.username, nextProfile.username);
      return { profile: nextProfile };
    });
  },

  conversations: INITIAL_CONVERSATIONS,
  messagesByChat: INITIAL_MESSAGES,

  sendMessage: (chatId, text) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    const now = new Date();
    const timeStr = now.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    const newMsg: Message = {
      id: `m-${Date.now()}`,
      senderId: "me",
      text: trimmed,
      timestamp: timeStr,
      isOwn: true,
      status: "sent",
    };

    set((state) => {
      const existing = state.messagesByChat[chatId] ?? [];
      return {
        messagesByChat: {
          ...state.messagesByChat,
          [chatId]: [...existing, newMsg],
        },
        conversations: state.conversations.map((conv) =>
          conv.id === chatId
            ? {
                ...conv,
                lastMessage: trimmed,
                timestamp: timeStr,
                unread: false,
                isTyping: true,
              }
            : conv
        ),
      };
    });

    // Simulate a brief 1-to-1 typing indicator & reply in mock mode
    setTimeout(() => {
      const replyTime = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      const replyText =
        MOCK_REPLIES[Math.floor(Math.random() * MOCK_REPLIES.length)];
      const replyMsg: Message = {
        id: `m-reply-${Date.now()}`,
        senderId: chatId,
        text: replyText,
        timestamp: replyTime,
        isOwn: false,
      };

      set((state) => {
        const current = state.messagesByChat[chatId] ?? [];
        return {
          messagesByChat: {
            ...state.messagesByChat,
            [chatId]: [
              ...current.map((m) =>
                m.id === newMsg.id ? { ...m, status: "read" as const } : m
              ),
              replyMsg,
            ],
          },
          conversations: state.conversations.map((conv) =>
            conv.id === chatId
              ? {
                  ...conv,
                  lastMessage: replyText,
                  timestamp: replyTime,
                  isTyping: false,
                }
              : conv
          ),
        };
      });
    }, 1100);
  },

  clearChatMessages: (chatId) =>
    set((state) => ({
      messagesByChat: {
        ...state.messagesByChat,
        [chatId]: [],
      },
      conversations: state.conversations.map((conv) =>
        conv.id === chatId
          ? { ...conv, lastMessage: "No messages yet", timestamp: "Now" }
          : conv
      ),
    })),

  markChatRead: (chatId) =>
    set((state) => ({
      conversations: state.conversations.map((conv) =>
        conv.id === chatId ? { ...conv, unread: false } : conv
      ),
    })),

  ensureConversationForContact: (contact) => {
    const { conversations, messagesByChat } = get();
    const existing = conversations.find((c) => c.id === contact.id);
    if (existing) return existing.id;

    const newConv: Conversation = {
      id: contact.id,
      name: contact.name,
      username: contact.username,
      avatar: contact.avatar,
      lastMessage: "Start an encrypted conversation",
      timestamp: "Now",
      unread: false,
      online: true,
      isTyping: false,
    };

    set({
      conversations: [newConv, ...conversations],
      messagesByChat: {
        ...messagesByChat,
        [contact.id]: messagesByChat[contact.id] ?? [],
      },
    });
    return contact.id;
  },

  discoverContacts: INITIAL_DISCOVER_CONTACTS,
  toggleAddContact: (contactId) =>
    set((state) => ({
      discoverContacts: state.discoverContacts.map((c) =>
        c.id === contactId ? { ...c, added: !c.added } : c
      ),
    })),

  settings: INITIAL_SETTINGS,
  toggleReadReceipts: () =>
    set((state) => {
      const nextVal = !state.settings.readReceipts;
      cookies.set(COOKIE_KEYS.readReceipts, String(nextVal));
      return {
        settings: {
          ...state.settings,
          readReceipts: nextVal,
        },
      };
    }),
  toggleMessagePreviews: () =>
    set((state) => {
      const nextVal = !state.settings.messagePreviews;
      cookies.set(COOKIE_KEYS.messagePreviews, String(nextVal));
      return {
        settings: {
          ...state.settings,
          messagePreviews: nextVal,
        },
      };
    }),
  setAppearance: (appearance) => {
    cookies.set(COOKIE_KEYS.appearance, appearance);
    set((state) => ({
      settings: { ...state.settings, appearance },
    }));
  },

  cookieConsent: null,
  hydrateFromCookies: () => {
    const consent = cookies.get(COOKIE_KEYS.consent);
    const appearance = cookies.get(COOKIE_KEYS.appearance);
    const readReceipts = cookies.get(COOKIE_KEYS.readReceipts);
    const messagePreviews = cookies.get(COOKIE_KEYS.messagePreviews);
    const displayName = cookies.get(COOKIE_KEYS.displayName);
    const username = cookies.get(COOKIE_KEYS.username);
    const slideRaw = cookies.get(COOKIE_KEYS.onboardingSlide);
    const slideNum = slideRaw ? Number(slideRaw) : NaN;

    set((state) => ({
      cookieConsent:
        consent === "accepted" || consent === "essential" ? consent : null,
      onboardingSlide:
        Number.isInteger(slideNum) && slideNum >= 0 && slideNum <= 2
          ? slideNum
          : state.onboardingSlide,
      profile: {
        ...state.profile,
        name: displayName || state.profile.name,
        username: username || state.profile.username,
      },
      settings: {
        ...state.settings,
        appearance:
          appearance === "dark" || appearance === "light"
            ? appearance
            : state.settings.appearance,
        readReceipts:
          readReceipts === "true" || readReceipts === "false"
            ? readReceipts === "true"
            : state.settings.readReceipts,
        messagePreviews:
          messagePreviews === "true" || messagePreviews === "false"
            ? messagePreviews === "true"
            : state.settings.messagePreviews,
      },
    }));
  },
  setCookieConsent: (consent) => {
    cookies.set(COOKIE_KEYS.consent, consent);
    set({ cookieConsent: consent });
  },
  resetCookies: () => {
    Object.values(COOKIE_KEYS).forEach((key) => cookies.remove(key));
    set({
      cookieConsent: null,
      isAuthenticated: false,
      authToken: null,
      registrationToken: null,
      onboardingSlide: 0,
      profile: CURRENT_USER,
      settings: INITIAL_SETTINGS,
    });
  },
}));

export function useThemeColors(): ThemePalette {
  const appearance = useAppStore((s) => s.settings.appearance);
  return appearance === "dark" ? Colors.dark : Colors.light;
}
