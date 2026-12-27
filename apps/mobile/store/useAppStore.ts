import { create } from "zustand";
import {
  COUNTRY_CODES,
  CURRENT_USER,
  INITIAL_SETTINGS,
} from "../constants/mockData";
import { Colors, ThemePalette } from "../constants/theme";
import { ApiError, apiService } from "../services/api";
import { COOKIE_KEYS, cookies } from "../services/cookies";
import { SocketEvent, socketService } from "../services/socket";
import {
  AppearanceMode,
  AppSettings,
  BlockedUser,
  Conversation,
  CountryCode,
  DiscoverContact,
  Message,
  UserProfile,
  UserSession,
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
  authHydrated: boolean;
  authLoading: boolean;
  authError: string | null;
  demoOtpHint: string | null;
  registrationToken: string | null;
  clearAuthFeedback: () => void;
  hydrateAuthSession: () => Promise<void>;
  requestOtp: (
    mode: "login" | "register",
    phoneOverride?: string
  ) => Promise<boolean>;
  loginWithOtp: (
    phoneOverride?: string,
    otpOverride?: string[]
  ) => Promise<boolean>;
  verifyRegisterStep1: (
    phoneOverride?: string,
    otpOverride?: string[]
  ) => Promise<boolean>;
  completeRegistration: (
    fullName: string,
    username: string
  ) => Promise<boolean>;
  logout: () => Promise<void>;

  profile: UserProfile;
  updateProfile: (
    patch: Partial<UserProfile>
  ) => Promise<{ ok: boolean; error?: string }>;

  sessions: UserSession[];
  blockedUsers: BlockedUser[];
  loadSessions: () => Promise<void>;
  revokeSession: (sessionId: string) => Promise<boolean>;
  revokeOtherSessions: () => Promise<void>;
  loadBlockedUsers: () => Promise<void>;
  blockUser: (userId: string) => Promise<{ ok: boolean; error?: string }>;
  unblockUser: (userId: string) => Promise<{ ok: boolean; error?: string }>;

  wsConnected: boolean;
  chatLoading: boolean;
  activeChatId: string | null;
  setActiveChatId: (chatId: string | null) => void;
  conversations: Conversation[];
  messagesByChat: Record<string, Message[]>;
  messageHasMoreByChat: Record<string, boolean>;
  messageCursorByChat: Record<string, string | null>;
  loadingMoreByChat: Record<string, boolean>;
  loadChatData: () => Promise<void>;
  loadConversationMessages: (chatId: string) => Promise<void>;
  loadEarlierMessages: (chatId: string) => Promise<void>;
  sendMessage: (chatId: string, text: string, existingClientMsgId?: string) => void;
  retryMessage: (chatId: string, clientMsgId: string) => void;
  setTyping: (chatId: string, isTyping: boolean) => void;
  clearChatMessages: (chatId: string) => Promise<void>;
  markChatRead: (chatId: string) => void;
  ensureConversationForContact: (contact: DiscoverContact) => Promise<string>;

  discoverContacts: DiscoverContact[];
  toggleAddContact: (contactId: string) => Promise<void>;

  settings: AppSettings;
  toggleReadReceipts: () => void;
  toggleMessagePreviews: () => void;
  setAppearance: (mode: AppearanceMode) => void;

  cookieConsent: CookieConsent;
  hydrateFromCookies: () => void;
  setCookieConsent: (consent: Exclude<CookieConsent, null>) => void;
  resetCookies: () => void;
}

const typingClearTimers = new Map<string, ReturnType<typeof setTimeout>>();
const pendingMessageTimers = new Map<string, ReturnType<typeof setTimeout>>();

function clearPendingMessageTimer(clientMsgId?: string) {
  if (!clientMsgId) return;
  const timer = pendingMessageTimers.get(clientMsgId);
  if (timer) {
    clearTimeout(timer);
    pendingMessageTimers.delete(clientMsgId);
  }
}

function resolveSyncedSettings(
  user: UserProfile,
  current: AppSettings
): AppSettings {
  const next: AppSettings = user.settings
    ? {
        appearance: user.settings.appearance,
        readReceipts: user.settings.readReceipts,
        messagePreviews: user.settings.messagePreviews,
      }
    : current;
  cookies.set(COOKIE_KEYS.appearance, next.appearance);
  cookies.set(COOKIE_KEYS.readReceipts, String(next.readReceipts));
  cookies.set(COOKIE_KEYS.messagePreviews, String(next.messagePreviews));
  return next;
}

function mergeMessageList(existing: Message[], incoming: Message): Message[] {
  const idx = existing.findIndex(
    (m) =>
      m.id === incoming.id ||
      (incoming.clientMsgId && m.clientMsgId === incoming.clientMsgId)
  );
  if (idx >= 0) {
    const next = [...existing];
    next[idx] = incoming;
    return next;
  }
  return [...existing, incoming];
}

function prependMessageList(existing: Message[], older: Message[]): Message[] {
  const seenIds = new Set(existing.map((m) => m.id));
  const uniqueOlder = older.filter((m) => !seenIds.has(m.id));
  return [...uniqueOlder, ...existing];
}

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
    username: "",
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
  authHydrated: false,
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
      set((state) => ({
        isAuthenticated: true,
        authHydrated: true,
        authToken: savedToken,
        profile: { ...CURRENT_USER, ...user },
        settings: resolveSyncedSettings(user, state.settings),
      }));
      socketService.connect(savedToken);
      void get().loadChatData();
    } catch (err) {
      if (
        savedToken &&
        err instanceof ApiError &&
        (err.status === 401 || err.status === 403)
      ) {
        cookies.remove(COOKIE_KEYS.authToken);
      }
      socketService.disconnect();
      set({ isAuthenticated: false, authHydrated: true, authToken: null });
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
          err instanceof Error
            ? err.message
            : "Failed to send verification code",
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
      set((state) => ({
        authLoading: false,
        isAuthenticated: true,
        authHydrated: true,
        authToken: token,
        demoOtpHint: null,
        profile: { ...CURRENT_USER, ...user },
        settings: resolveSyncedSettings(user, state.settings),
      }));
      socketService.connect(token);
      void get().loadChatData();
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
        authHydrated: true,
        authToken: token,
        registrationToken: null,
        authDraft: { ...state.authDraft, fullName, username },
        profile: { ...CURRENT_USER, ...user },
        settings: resolveSyncedSettings(user, state.settings),
      }));
      socketService.connect(token);
      void get().loadChatData();
      return true;
    } catch (err) {
      set({
        authLoading: false,
        authError: err instanceof Error ? err.message : "Registration failed",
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
    socketService.disconnect();
    cookies.remove(COOKIE_KEYS.authToken);
    set({
      isAuthenticated: false,
      authHydrated: true,
      authToken: null,
      registrationToken: null,
      demoOtpHint: null,
      authError: null,
      wsConnected: false,
      activeChatId: null,
      conversations: [],
      messagesByChat: {},
      messageHasMoreByChat: {},
      messageCursorByChat: {},
      loadingMoreByChat: {},
      discoverContacts: [],
      sessions: [],
      blockedUsers: [],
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
          avatar: patch.avatar,
        });
        cookies.set(COOKIE_KEYS.displayName, user.name);
        cookies.set(COOKIE_KEYS.username, user.username);
        set((state) => ({ profile: { ...state.profile, ...user } }));
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error ? err.message : "Failed to update profile",
        };
      }
    }
    set((state) => {
      const nextProfile = { ...state.profile, ...patch };
      cookies.set(COOKIE_KEYS.displayName, nextProfile.name);
      cookies.set(COOKIE_KEYS.username, nextProfile.username);
      return { profile: nextProfile };
    });
    return { ok: true };
  },

  sessions: [],
  blockedUsers: [],
  loadSessions: async () => {
    if (!get().isAuthenticated) return;
    try {
      const sessions = await apiService.fetchSessions();
      set((state) => ({
        sessions,
        profile: { ...state.profile, activeSessionsCount: sessions.length },
      }));
    } catch {
      // Ignore transient network errors
    }
  },
  revokeSession: async (sessionId) => {
    try {
      await apiService.revokeSession(sessionId);
      set((state) => {
        const next = state.sessions.filter((s) => s.id !== sessionId);
        return {
          sessions: next,
          profile: { ...state.profile, activeSessionsCount: next.length },
        };
      });
      return true;
    } catch {
      return false;
    }
  },
  revokeOtherSessions: async () => {
    try {
      await apiService.revokeOtherSessions();
      await get().loadSessions();
    } catch {
      // Ignore transient errors
    }
  },
  loadBlockedUsers: async () => {
    if (!get().isAuthenticated) return;
    try {
      const blockedUsers = await apiService.fetchBlockedUsers();
      set((state) => ({
        blockedUsers,
        profile: { ...state.profile, blockedCount: blockedUsers.length },
      }));
    } catch {
      // Ignore transient errors
    }
  },
  blockUser: async (userId) => {
    try {
      const res = await apiService.blockUser(userId);
      set((state) => ({
        profile: { ...state.profile, blockedCount: res.blockedCount },
        conversations: state.conversations.map((c) =>
          c.peerId === userId ? { ...c, isBlockedByMe: true } : c
        ),
        discoverContacts: state.discoverContacts.filter((c) => c.id !== userId),
      }));
      void get().loadBlockedUsers();
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to block user",
      };
    }
  },
  unblockUser: async (userId) => {
    try {
      const res = await apiService.unblockUser(userId);
      set((state) => ({
        profile: { ...state.profile, blockedCount: res.blockedCount },
        blockedUsers: state.blockedUsers.filter((u) => u.id !== userId),
        conversations: state.conversations.map((c) =>
          c.peerId === userId ? { ...c, isBlockedByMe: false } : c
        ),
      }));
      void get().loadChatData();
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to unblock user",
      };
    }
  },

  wsConnected: false,
  chatLoading: false,
  activeChatId: null,
  setActiveChatId: (activeChatId) => set({ activeChatId }),
  conversations: [],
  messagesByChat: {},
  messageHasMoreByChat: {},
  messageCursorByChat: {},
  loadingMoreByChat: {},
  discoverContacts: [],

  loadChatData: async () => {
    if (!get().isAuthenticated) return;
    set({ chatLoading: true });
    try {
      const [conversations, discoverContacts] = await Promise.all([
        apiService.fetchConversations(),
        apiService.fetchDiscoverContacts(),
      ]);
      set({ conversations, discoverContacts, chatLoading: false });
    } catch {
      set({ chatLoading: false });
    }
  },

  loadConversationMessages: async (chatId) => {
    if (!get().isAuthenticated || !chatId) return;
    try {
      const page = await apiService.fetchMessages(chatId, { limit: 30 });
      set((state) => {
        const existingFailed = (state.messagesByChat[chatId] ?? []).filter(
          (m) => m.status === "failed"
        );
        const serverIds = new Set(page.messages.map((m) => m.id));
        const merged = [
          ...page.messages,
          ...existingFailed.filter((m) => !serverIds.has(m.id)),
        ];
        return {
          messagesByChat: {
            ...state.messagesByChat,
            [chatId]: merged,
          },
          messageHasMoreByChat: {
            ...state.messageHasMoreByChat,
            [chatId]: page.hasMore,
          },
          messageCursorByChat: {
            ...state.messageCursorByChat,
            [chatId]: page.nextCursor,
          },
        };
      });
    } catch {
      // Keep existing local messages on transient error
    }
  },

  loadEarlierMessages: async (chatId) => {
    const state = get();
    if (
      !state.isAuthenticated ||
      !chatId ||
      state.loadingMoreByChat[chatId] ||
      !state.messageHasMoreByChat[chatId]
    ) {
      return;
    }
    const cursor = state.messageCursorByChat[chatId];
    if (!cursor) return;

    set((prev) => ({
      loadingMoreByChat: { ...prev.loadingMoreByChat, [chatId]: true },
    }));

    try {
      const page = await apiService.fetchMessages(chatId, {
        before: cursor,
        limit: 30,
      });
      set((prev) => ({
        messagesByChat: {
          ...prev.messagesByChat,
          [chatId]: prependMessageList(
            prev.messagesByChat[chatId] ?? [],
            page.messages
          ),
        },
        messageHasMoreByChat: {
          ...prev.messageHasMoreByChat,
          [chatId]: page.hasMore,
        },
        messageCursorByChat: {
          ...prev.messageCursorByChat,
          [chatId]: page.nextCursor,
        },
        loadingMoreByChat: { ...prev.loadingMoreByChat, [chatId]: false },
      }));
    } catch {
      set((prev) => ({
        loadingMoreByChat: { ...prev.loadingMoreByChat, [chatId]: false },
      }));
    }
  },

  sendMessage: (chatId, text, existingClientMsgId) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    const now = new Date();
    const timeStr = now.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    const clientMsgId =
      existingClientMsgId ||
      `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const optimisticMsg: Message = {
      id: clientMsgId,
      conversationId: chatId,
      senderId: get().profile.id,
      clientMsgId,
      text: trimmed,
      timestamp: timeStr,
      isOwn: true,
      status: "sending",
    };

    set((state) => {
      const existing = state.messagesByChat[chatId] ?? [];
      const targetConv = state.conversations.find((c) => c.id === chatId);
      const updatedConvs = targetConv
        ? [
            {
              ...targetConv,
              lastMessage: trimmed,
              timestamp: timeStr,
              unread: false,
              unreadCount: 0,
            },
            ...state.conversations.filter((c) => c.id !== chatId),
          ]
        : state.conversations;

      return {
        messagesByChat: {
          ...state.messagesByChat,
          [chatId]: mergeMessageList(existing, optimisticMsg),
        },
        conversations: updatedConvs,
      };
    });

    const markFailed = (errorMessage: string) => {
      clearPendingMessageTimer(clientMsgId);
      set((state) => ({
        messagesByChat: {
          ...state.messagesByChat,
          [chatId]: (state.messagesByChat[chatId] ?? []).map((m) =>
            m.clientMsgId === clientMsgId || m.id === clientMsgId
              ? { ...m, status: "failed", errorMessage }
              : m
          ),
        },
      }));
    };

    const sentOverWs = socketService.sendMessage(chatId, trimmed, clientMsgId);
    if (sentOverWs) {
      clearPendingMessageTimer(clientMsgId);
      pendingMessageTimers.set(
        clientMsgId,
        setTimeout(() => {
          pendingMessageTimers.delete(clientMsgId);
          const current = (get().messagesByChat[chatId] ?? []).find(
            (m) => m.clientMsgId === clientMsgId || m.id === clientMsgId
          );
          if (current && current.status === "sending") {
            markFailed("Delivery timed out. Tap to retry.");
          }
        }, 8000)
      );
      return;
    }

    void apiService
      .sendMessageHttp(chatId, trimmed, clientMsgId)
      .then((saved) => {
        clearPendingMessageTimer(clientMsgId);
        set((state) => ({
          messagesByChat: {
            ...state.messagesByChat,
            [chatId]: mergeMessageList(
              state.messagesByChat[chatId] ?? [],
              saved
            ),
          },
        }));
      })
      .catch((err) => {
        markFailed(
          err instanceof Error ? err.message : "Failed to send. Tap to retry."
        );
      });
  },

  retryMessage: (chatId, clientMsgId) => {
    const target = (get().messagesByChat[chatId] ?? []).find(
      (m) => m.clientMsgId === clientMsgId || m.id === clientMsgId
    );
    if (!target) return;
    get().sendMessage(chatId, target.text, target.clientMsgId || target.id);
  },

  setTyping: (chatId, isTyping) => {
    socketService.sendTyping(chatId, isTyping);
  },

  clearChatMessages: async (chatId) => {
    set((state) => ({
      messagesByChat: {
        ...state.messagesByChat,
        [chatId]: [],
      },
      messageHasMoreByChat: {
        ...state.messageHasMoreByChat,
        [chatId]: false,
      },
      messageCursorByChat: {
        ...state.messageCursorByChat,
        [chatId]: null,
      },
      conversations: state.conversations.map((conv) =>
        conv.id === chatId
          ? {
              ...conv,
              lastMessage: "No messages yet",
              timestamp: "Now",
              unread: false,
              unreadCount: 0,
            }
          : conv
      ),
    }));
    try {
      await apiService.clearConversationMessages(chatId);
    } catch {
      // Ignore network errors
    }
  },

  markChatRead: (chatId) => {
    const sendReceipt = get().settings.readReceipts;
    set((state) => ({
      conversations: state.conversations.map((conv) =>
        conv.id === chatId ? { ...conv, unread: false, unreadCount: 0 } : conv
      ),
    }));
    const sentWs = socketService.sendMarkRead(chatId, sendReceipt);
    if (!sentWs) {
      void apiService.markConversationRead(chatId, sendReceipt).catch(() => {});
    }
  },

  ensureConversationForContact: async (contact) => {
    const existing = get().conversations.find(
      (c) => c.peerId === contact.id || c.id === contact.id
    );
    if (existing) return existing.id;

    const conv = await apiService.createDirectConversation(contact.id);
    set((state) => {
      const already = state.conversations.some((c) => c.id === conv.id);
      return {
        conversations: already
          ? state.conversations
          : [conv, ...state.conversations],
        messagesByChat: {
          ...state.messagesByChat,
          [conv.id]: state.messagesByChat[conv.id] ?? [],
        },
      };
    });
    return conv.id;
  },

  toggleAddContact: async (contactId) => {
    set((state) => ({
      discoverContacts: state.discoverContacts.map((c) =>
        c.id === contactId ? { ...c, added: !c.added } : c
      ),
    }));
    try {
      const res = await apiService.toggleContact(contactId);
      set((state) => ({
        discoverContacts: state.discoverContacts.map((c) =>
          c.id === contactId ? { ...c, added: res.added } : c
        ),
      }));
    } catch {
      // Revert on failure
      set((state) => ({
        discoverContacts: state.discoverContacts.map((c) =>
          c.id === contactId ? { ...c, added: !c.added } : c
        ),
      }));
    }
  },

  settings: INITIAL_SETTINGS,
  toggleReadReceipts: () => {
    const nextVal = !get().settings.readReceipts;
    cookies.set(COOKIE_KEYS.readReceipts, String(nextVal));
    set((state) => ({
      settings: {
        ...state.settings,
        readReceipts: nextVal,
      },
    }));
    if (get().isAuthenticated) {
      void apiService.updateMe({ readReceipts: nextVal }).catch(() => {});
    }
  },
  toggleMessagePreviews: () => {
    const nextVal = !get().settings.messagePreviews;
    cookies.set(COOKIE_KEYS.messagePreviews, String(nextVal));
    set((state) => ({
      settings: {
        ...state.settings,
        messagePreviews: nextVal,
      },
    }));
    if (get().isAuthenticated) {
      void apiService.updateMe({ messagePreviews: nextVal }).catch(() => {});
    }
  },
  setAppearance: (appearance) => {
    cookies.set(COOKIE_KEYS.appearance, appearance);
    set((state) => ({
      settings: { ...state.settings, appearance },
    }));
    if (get().isAuthenticated) {
      void apiService.updateMe({ appearance }).catch(() => {});
    }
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
    socketService.disconnect();
    Object.values(COOKIE_KEYS).forEach((key) => cookies.remove(key));
    set({
      cookieConsent: null,
      isAuthenticated: false,
      authHydrated: true,
      authToken: null,
      registrationToken: null,
      wsConnected: false,
      activeChatId: null,
      onboardingSlide: 0,
      profile: CURRENT_USER,
      conversations: [],
      messagesByChat: {},
      discoverContacts: [],
      settings: INITIAL_SETTINGS,
    });
  },
}));

// Subscribe store once to live WebSocket events
socketService.onEvent((event: SocketEvent) => {
  const state = useAppStore.getState();

  if (event.type === "connectionChange") {
    useAppStore.setState({ wsConnected: event.connected });
    return;
  }

  if (event.type === "authenticated") {
    const onlineSet = new Set(event.onlineUserIds);
    useAppStore.setState((prev) => ({
      conversations: prev.conversations.map((conv) => ({
        ...conv,
        online: conv.peerId ? onlineSet.has(conv.peerId) : conv.online,
        lastSeen:
          conv.peerId && onlineSet.has(conv.peerId) ? undefined : conv.lastSeen,
      })),
      discoverContacts: prev.discoverContacts.map((c) => ({
        ...c,
        online: onlineSet.has(c.id),
      })),
    }));
    return;
  }

  if (event.type === "presence") {
    useAppStore.setState((prev) => ({
      conversations: prev.conversations.map((conv) =>
        conv.peerId === event.userId
          ? {
              ...conv,
              online: event.online,
              lastSeen: event.online
                ? undefined
                : event.lastSeen || conv.lastSeen,
              isTyping: event.online ? conv.isTyping : false,
            }
          : conv
      ),
      discoverContacts: prev.discoverContacts.map((c) =>
        c.id === event.userId ? { ...c, online: event.online } : c
      ),
    }));
    return;
  }

  if (event.type === "typing") {
    const existingTimer = typingClearTimers.get(event.conversationId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      typingClearTimers.delete(event.conversationId);
    }

    useAppStore.setState((prev) => ({
      conversations: prev.conversations.map((conv) =>
        conv.id === event.conversationId
          ? { ...conv, isTyping: event.isTyping }
          : conv
      ),
    }));

    if (event.isTyping) {
      const timer = setTimeout(() => {
        typingClearTimers.delete(event.conversationId);
        useAppStore.setState((prev) => ({
          conversations: prev.conversations.map((conv) =>
            conv.id === event.conversationId
              ? { ...conv, isTyping: false }
              : conv
          ),
        }));
      }, 3500);
      typingClearTimers.set(event.conversationId, timer);
    }
    return;
  }

  if (event.type === "message") {
    const { conversationId, message } = event;
    clearPendingMessageTimer(message.clientMsgId);
    const isViewingThisChat = state.activeChatId === conversationId;
    const hasConversation = state.conversations.some(
      (c) => c.id === conversationId
    );

    useAppStore.setState((prev) => {
      const currentMsgs = prev.messagesByChat[conversationId] ?? [];
      const nextMsgs = mergeMessageList(currentMsgs, message);

      const targetConv = prev.conversations.find(
        (c) => c.id === conversationId
      );
      const nextUnread = !message.isOwn && !isViewingThisChat;
      const nextUnreadCount = nextUnread
        ? (targetConv?.unreadCount ?? 0) + 1
        : 0;

      const updatedConvs = targetConv
        ? [
            {
              ...targetConv,
              lastMessage: message.text,
              timestamp: message.timestamp,
              unread: nextUnread,
              unreadCount: nextUnreadCount,
              isTyping: message.isOwn ? targetConv.isTyping : false,
            },
            ...prev.conversations.filter((c) => c.id !== conversationId),
          ]
        : prev.conversations;

      return {
        messagesByChat: {
          ...prev.messagesByChat,
          [conversationId]: nextMsgs,
        },
        conversations: updatedConvs,
      };
    });

    if (!hasConversation) {
      void useAppStore.getState().loadChatData();
    }
    if (!message.isOwn && isViewingThisChat) {
      useAppStore.getState().markChatRead(conversationId);
    }
    return;
  }

  if (event.type === "deliveryReceipt") {
    const { conversationId, recipientId, messageIds } = event;
    if (recipientId === state.profile.id) return;
    const idSet = new Set(messageIds);

    useAppStore.setState((prev) => {
      const msgs = prev.messagesByChat[conversationId];
      if (!msgs) return {};
      return {
        messagesByChat: {
          ...prev.messagesByChat,
          [conversationId]: msgs.map((m) =>
            m.isOwn &&
            m.status !== "read" &&
            (idSet.size === 0 || idSet.has(m.id))
              ? { ...m, status: "delivered" }
              : m
          ),
        },
      };
    });
    return;
  }

  if (event.type === "readReceipt") {
    const { conversationId, readerId, messageIds } = event;
    if (readerId === state.profile.id) return;
    const idSet = new Set(messageIds);

    useAppStore.setState((prev) => {
      const msgs = prev.messagesByChat[conversationId];
      if (!msgs) return {};
      return {
        messagesByChat: {
          ...prev.messagesByChat,
          [conversationId]: msgs.map((m) =>
            m.isOwn && (idSet.size === 0 || idSet.has(m.id))
              ? { ...m, status: "read" }
              : m
          ),
        },
      };
    });
    return;
  }

  if (event.type === "error" && event.conversationId && event.clientMsgId) {
    clearPendingMessageTimer(event.clientMsgId);
    useAppStore.setState((prev) => {
      const msgs = prev.messagesByChat[event.conversationId!];
      if (!msgs) return {};
      return {
        messagesByChat: {
          ...prev.messagesByChat,
          [event.conversationId!]: msgs.map((m) =>
            m.clientMsgId === event.clientMsgId || m.id === event.clientMsgId
              ? { ...m, status: "failed", errorMessage: event.message }
              : m
          ),
        },
      };
    });
  }
});

export function useThemeColors(): ThemePalette {
  const appearance = useAppStore((s) => s.settings.appearance);
  return appearance === "dark" ? Colors.dark : Colors.light;
}
