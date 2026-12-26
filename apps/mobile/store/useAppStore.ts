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
import {
  AppearanceMode,
  AppSettings,
  Conversation,
  CountryCode,
  DiscoverContact,
  Message,
  UserProfile,
} from "../types";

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

  profile: UserProfile;
  updateProfile: (patch: Partial<UserProfile>) => void;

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
}

const MOCK_REPLIES = [
  "Got it! Let me take a quick look and follow right up.",
  "Sounds good to me — see you on the next draft.",
  "Love that idea ✨ Let's lock it in.",
  "Received and noted!",
];

export const useAppStore = create<AppState>((set, get) => ({
  onboardingSlide: 0,
  setOnboardingSlide: (slide) => set({ onboardingSlide: slide }),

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
    set((state) => ({
      authDraft: { ...state.authDraft, fullName, username },
      profile: {
        ...state.profile,
        name: fullName.trim() || state.profile.name,
        username: username.trim() || state.profile.username,
      },
    })),

  profile: CURRENT_USER,
  updateProfile: (patch) =>
    set((state) => ({ profile: { ...state.profile, ...patch } })),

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
    set((state) => ({
      settings: {
        ...state.settings,
        readReceipts: !state.settings.readReceipts,
      },
    })),
  toggleMessagePreviews: () =>
    set((state) => ({
      settings: {
        ...state.settings,
        messagePreviews: !state.settings.messagePreviews,
      },
    })),
  setAppearance: (appearance) =>
    set((state) => ({
      settings: { ...state.settings, appearance },
    })),
}));

export function useThemeColors(): ThemePalette {
  const appearance = useAppStore((s) => s.settings.appearance);
  return appearance === "dark" ? Colors.dark : Colors.light;
}
