import { create } from "zustand";
import {
  COUNTRY_CODES,
  CURRENT_USER,
  INITIAL_SETTINGS,
} from "../constants/mockData";
import { Colors, ThemePalette } from "../constants/theme";
import { ApiError, apiService, setUnauthorizedHandler } from "../services/api";
import { COOKIE_KEYS, cookies } from "../services/cookies";
import {
  getNotificationPermission,
  isDocumentHidden,
  requestNotificationPermission,
  showBrowserNotification,
} from "../services/notifications";
import { SocketEvent, socketService } from "../services/socket";
import { webrtcCallManager } from "../services/webrtcCall";
import { webrtcTransferManager } from "../services/webrtcTransfer";
import {
  ActiveCallState,
  AppearanceMode,
  AppSettings,
  BlockedUser,
  CallMode,
  Conversation,
  CountryCode,
  DiscoverContact,
  FileTransferItem,
  Message,
  PendingConnectionRequest,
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
  pendingConnections: {
    incoming: PendingConnectionRequest[];
    outgoing: PendingConnectionRequest[];
  };
  loadPendingConnections: () => Promise<void>;
  sendConnectionRequest: (
    targetUserId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  sendConnectionRequestByUsername: (
    username: string
  ) => Promise<{ ok: boolean; status?: string; error?: string }>;
  cancelConnectionRequest: (
    requestId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  respondToConnectionRequest: (
    requestId: string,
    action: "accept" | "decline"
  ) => Promise<{ ok: boolean; conversationId?: string; error?: string }>;
  pendingConnectUsername: string | null;
  setPendingConnectUsername: (username: string | null) => void;
  postAuthRedirect: string | null;
  setPostAuthRedirect: (path: string | null) => void;

  fileTransfersByChat: Record<string, FileTransferItem[]>;
  startFileTransfer: (
    chatId: string,
    peerId: string,
    file: File
  ) => Promise<{ ok: boolean; error?: string }>;
  acceptFileTransfer: (transferId: string) => Promise<void>;
  rejectFileTransfer: (transferId: string) => void;
  cancelFileTransfer: (transferId: string) => void;

  activeCall: ActiveCallState | null;
  startCall: (
    chatId: string,
    mode: CallMode
  ) => Promise<{ ok: boolean; error?: string }>;

  browserNotificationsEnabled: boolean;
  toggleBrowserNotifications: () => Promise<void>;
  pendingNotificationChatId: string | null;
  clearPendingNotificationChatId: () => void;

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
  pendingConnections: { incoming: [], outgoing: [] },
  fileTransfersByChat: {},
  activeCall: null,
  browserNotificationsEnabled: false,
  pendingNotificationChatId: null,
  clearPendingNotificationChatId: () => set({ pendingNotificationChatId: null }),
  pendingConnectUsername: null,
  setPendingConnectUsername: (pendingConnectUsername) =>
    set({ pendingConnectUsername }),
  postAuthRedirect: null,
  setPostAuthRedirect: (postAuthRedirect) => set({ postAuthRedirect }),

  loadChatData: async () => {
    if (!get().isAuthenticated) return;
    set({ chatLoading: true });
    try {
      const [conversations, discoverContacts, pendingConnections] =
        await Promise.all([
          apiService.fetchConversations(),
          apiService.fetchDiscoverContacts(),
          apiService.fetchPendingConnections(),
        ]);
      set({
        conversations,
        discoverContacts,
        pendingConnections,
        chatLoading: false,
      });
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

  loadPendingConnections: async () => {
    if (!get().isAuthenticated) return;
    try {
      const pendingConnections = await apiService.fetchPendingConnections();
      set({ pendingConnections });
    } catch {
      // Ignore transient errors
    }
  },

  sendConnectionRequest: async (targetUserId) => {
    try {
      const res = await apiService.sendConnectionRequest(targetUserId);
      set((state) => ({
        discoverContacts: state.discoverContacts.map((c) =>
          c.id === targetUserId
            ? {
                ...c,
                added: res.status === "connected",
                connectionStatus:
                  res.status === "connected"
                    ? "connected"
                    : "outgoing_pending",
                pendingRequestId: res.request?.id,
              }
            : c
        ),
      }));
      void get().loadPendingConnections();
      if (res.status === "connected") {
        void get().loadChatData();
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not send connection request",
      };
    }
  },

  sendConnectionRequestByUsername: async (username) => {
    try {
      const res = await apiService.sendConnectionRequest({ username });
      void get().loadChatData();
      return { ok: true, status: res.status };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not send connection request",
      };
    }
  },

  cancelConnectionRequest: async (requestId) => {
    try {
      const res = await apiService.cancelConnectionRequest(requestId);
      set((state) => ({
        pendingConnections: {
          incoming: state.pendingConnections.incoming.filter(
            (r) => r.id !== requestId
          ),
          outgoing: state.pendingConnections.outgoing.filter(
            (r) => r.id !== requestId
          ),
        },
        discoverContacts: state.discoverContacts.map((c) =>
          c.id === res.recipientId || c.pendingRequestId === requestId
            ? {
                ...c,
                added: false,
                connectionStatus: "none",
                pendingRequestId: undefined,
              }
            : c
        ),
      }));
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not cancel connection request",
      };
    }
  },

  respondToConnectionRequest: async (requestId, action) => {
    try {
      const res = await apiService.respondToConnectionRequest(
        requestId,
        action
      );
      set((state) => ({
        pendingConnections: {
          incoming: state.pendingConnections.incoming.filter(
            (r) => r.id !== requestId
          ),
          outgoing: state.pendingConnections.outgoing.filter(
            (r) => r.id !== requestId
          ),
        },
        discoverContacts: state.discoverContacts.map((c) =>
          c.id === res.requesterId
            ? {
                ...c,
                added: action === "accept",
                connectionStatus:
                  action === "accept" ? "connected" : "none",
                pendingRequestId: undefined,
              }
            : c
        ),
      }));
      if (action === "accept") {
        void get().loadChatData();
      }
      return { ok: true, conversationId: res.conversation?.id };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not respond to request",
      };
    }
  },

  startFileTransfer: async (chatId, peerId, file) => {
    try {
      const item = await webrtcTransferManager.startFileSend({
        conversationId: chatId,
        peerId,
        file,
      });
      set((state) => ({
        fileTransfersByChat: {
          ...state.fileTransfersByChat,
          [chatId]: [...(state.fileTransfersByChat[chatId] ?? []), item],
        },
      }));
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error ? err.message : "Failed to start file transfer",
      };
    }
  },

  acceptFileTransfer: async (transferId) => {
    await webrtcTransferManager.acceptIncomingTransfer(transferId);
  },

  rejectFileTransfer: (transferId) => {
    webrtcTransferManager.rejectIncomingTransfer(transferId);
  },

  cancelFileTransfer: (transferId) => {
    webrtcTransferManager.cancelTransfer(transferId);
  },

  startCall: async (chatId, mode) => {
    const conv = get().conversations.find((c) => c.id === chatId);
    if (!conv || !conv.peerId) {
      return { ok: false, error: "Peer details not available for call." };
    }
    if (conv.isBlockedByMe || conv.isBlockedByPeer) {
      return { ok: false, error: "Calls are disabled for blocked users." };
    }
    if (!conv.online) {
      return { ok: false, error: `${conv.name} is currently offline.` };
    }
    try {
      await webrtcCallManager.startCall({
        conversationId: chatId,
        peerId: conv.peerId,
        peerName: conv.name,
        peerUsername: conv.username,
        peerAvatar: conv.avatar,
        mode,
      });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Could not start call",
      };
    }
  },

  toggleBrowserNotifications: async () => {
    const current = get().browserNotificationsEnabled;
    if (!current) {
      const perm = await requestNotificationPermission();
      const enabled = perm === "granted";
      cookies.set(COOKIE_KEYS.browserNotifications, String(enabled));
      set({ browserNotificationsEnabled: enabled });
      return;
    }
    cookies.set(COOKIE_KEYS.browserNotifications, "false");
    set({ browserNotificationsEnabled: false });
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
    const browserNotifRaw = cookies.get(COOKIE_KEYS.browserNotifications);
    const slideRaw = cookies.get(COOKIE_KEYS.onboardingSlide);
    const slideNum = slideRaw ? Number(slideRaw) : NaN;
    const permGranted = getNotificationPermission() === "granted";

    set((state) => ({
      cookieConsent:
        consent === "accepted" || consent === "essential" ? consent : null,
      browserNotificationsEnabled:
        browserNotifRaw === "true"
          ? permGranted
          : browserNotifRaw === "false"
          ? false
          : permGranted,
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
      postAuthRedirect: null,
      onboardingSlide: 0,
      profile: CURRENT_USER,
      conversations: [],
      messagesByChat: {},
      discoverContacts: [],
      pendingConnections: { incoming: [], outgoing: [] },
      sessions: [],
      blockedUsers: [],
      fileTransfersByChat: {},
      settings: INITIAL_SETTINGS,
    });
  },
}));

setUnauthorizedHandler(() => {
  const current = useAppStore.getState();
  if (!current.isAuthenticated) return;
  socketService.disconnect();
  cookies.remove(COOKIE_KEYS.authToken);
  useAppStore.setState({
    isAuthenticated: false,
    authHydrated: true,
    authToken: null,
    registrationToken: null,
    wsConnected: false,
    activeChatId: null,
    conversations: [],
    messagesByChat: {},
    discoverContacts: [],
    pendingConnections: { incoming: [], outgoing: [] },
    sessions: [],
    blockedUsers: [],
    fileTransfersByChat: {},
  });
});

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
    if (!message.isOwn && isViewingThisChat && !isDocumentHidden()) {
      useAppStore.getState().markChatRead(conversationId);
    }
    if (
      !message.isOwn &&
      state.browserNotificationsEnabled &&
      (!isViewingThisChat || isDocumentHidden())
    ) {
      const conv = useAppStore
        .getState()
        .conversations.find((c) => c.id === conversationId);
      const senderTitle = conv?.name || "New message";
      const body = state.settings.messagePreviews
        ? `${conv?.username ? `${conv.username}: ` : ""}${message.text}`
        : "New private message";
      showBrowserNotification({
        title: senderTitle,
        body,
        tag: `krypt-msg-${conversationId}`,
        onClick: () => {
          useAppStore.setState({ pendingNotificationChatId: conversationId });
        },
      });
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
    return;
  }

  if (
    event.type === "connection:request" ||
    event.type === "connection:accepted" ||
    event.type === "connection:declined" ||
    event.type === "connection:cancelled"
  ) {
    void useAppStore.getState().loadChatData();
    if (event.type === "connection:request" && state.browserNotificationsEnabled) {
      showBrowserNotification({
        title: "New connection request",
        body: `${event.request.peer.name} (${event.request.peer.username}) wants to connect`,
        tag: `krypt-conn-${event.request.id}`,
      });
    }
    return;
  }

  if (event.type === "rtc:file-offer") {
    const item = webrtcTransferManager.registerIncomingOffer(event);
    useAppStore.setState((prev) => ({
      fileTransfersByChat: {
        ...prev.fileTransfersByChat,
        [event.conversationId]: [
          ...(prev.fileTransfersByChat[event.conversationId] ?? []),
          item,
        ],
      },
    }));
    if (state.browserNotificationsEnabled && isDocumentHidden()) {
      showBrowserNotification({
        title: "Incoming file transfer",
        body: `${event.name} (${Math.max(1, Math.round(event.size / (1024 * 1024)))} MB)`,
        tag: `krypt-file-${event.transferId}`,
        onClick: () => {
          useAppStore.setState({ pendingNotificationChatId: event.conversationId });
        },
      });
    }
    return;
  }

  if (
    event.type === "rtc:file-accept" ||
    event.type === "rtc:file-reject" ||
    event.type === "rtc:file-cancel" ||
    (event.type === "rtc:error" && event.transferId) ||
    ((event.type === "rtc:offer" ||
      event.type === "rtc:answer" ||
      event.type === "rtc:ice") &&
      event.purpose === "file")
  ) {
    void webrtcTransferManager.handleSignal(event);
    return;
  }

  if (event.type === "rtc:call-invite") {
    const conv = state.conversations.find((c) => c.id === event.conversationId);
    const contact = state.discoverContacts.find((c) => c.id === event.fromUserId);
    const peerName = conv?.name || contact?.name || "KRYPT Contact";
    const peerUsername = conv?.username || contact?.username || "";
    const peerAvatar = conv?.avatar || contact?.avatar || "";

    const acceptedForRing = webrtcCallManager.receiveInvite({
      callId: event.callId,
      conversationId: event.conversationId,
      peerId: event.fromUserId,
      peerName,
      peerUsername,
      peerAvatar,
      mode: event.mode,
      fromSocketId: event.fromSocketId,
    });

    if (acceptedForRing && state.browserNotificationsEnabled && isDocumentHidden()) {
      showBrowserNotification({
        title: `Incoming ${event.mode} call`,
        body: `${peerName} is calling you on KRYPT`,
        tag: `krypt-call-${event.callId}`,
        requireInteraction: true,
      });
    }
    return;
  }

  if (
    event.type === "rtc:call-accept" ||
    event.type === "rtc:call-reject" ||
    event.type === "rtc:call-hangup" ||
    event.type === "rtc:call-claimed" ||
    (event.type === "rtc:error" && event.callId) ||
    ((event.type === "rtc:offer" ||
      event.type === "rtc:answer" ||
      event.type === "rtc:ice") &&
      event.purpose === "call")
  ) {
    void webrtcCallManager.handleSignal(event);
  }
});

webrtcTransferManager.onUpdate((patch) => {
  useAppStore.setState((prev) => {
    const nextByChat: Record<string, FileTransferItem[]> = {};
    let changed = false;
    for (const [chatId, list] of Object.entries(prev.fileTransfersByChat)) {
      const idx = list.findIndex((t) => t.transferId === patch.transferId);
      if (idx >= 0) {
        changed = true;
        const nextList = [...list];
        nextList[idx] = { ...nextList[idx], ...patch };
        nextByChat[chatId] = nextList;
      } else {
        nextByChat[chatId] = list;
      }
    }
    return changed ? { fileTransfersByChat: nextByChat } : {};
  });
});

webrtcCallManager.onCallState((activeCall) => {
  useAppStore.setState({ activeCall });
});

export function useThemeColors(): ThemePalette {
  const appearance = useAppStore((s) => s.settings.appearance);
  return appearance === "dark" ? Colors.dark : Colors.light;
}
