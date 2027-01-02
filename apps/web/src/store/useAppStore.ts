import { create } from "zustand";
import {
  COUNTRY_CODES,
  CURRENT_USER,
  INITIAL_SETTINGS,
} from "../constants/mockData";
import { Colors, ThemePalette } from "../constants/theme";
import {
  ApiError,
  apiService,
  isTransientOfflineError,
  setUnauthorizedHandler,
} from "../services/api";
import { sanitizeInternalRedirect } from "../services/authRedirect";
import { COOKIE_KEYS, cookies } from "../services/cookies";
import {
  clearKeyVault,
  clearPeerVerification,
  computeSafetyNumber,
  createOrGetMyGroupSenderKey,
  decodeJwtSessionId,
  decryptAndImportSenderKeyDistributions,
  decryptGroupMessageWithSenderKey,
  decryptKeyBackupWithPin,
  decryptMessageEnvelope,
  encryptGroupMessageWithSenderKey,
  encryptKeyBackupWithPin,
  encryptMessageForDevices,
  encryptMessageWithRatchetForDevices,
  encryptSenderKeyDistributionsForRecipients,
  ensureLocalDeviceKeypair,
  generateAdditionalOneTimePreKeys,
  getAllLocalPrivateKeys,
  getDevicePreKeyUploadPayload,
  getMissingSenderKeyRecipientSessions,
  getVerifiedPeerRecord,
  markPeerSafetyNumberVerified,
  markSenderKeyDistributedToSessions,
} from "../services/crypto";
import {
  base64ToRawBytes,
  encryptAndUploadAttachment,
  MAX_PERSISTENT_ATTACHMENT_BYTES,
  rawBytesToBase64,
} from "../services/media";
import { networkMonitor } from "../services/network";
import {
  OfflineQueueItem,
  OfflineSnapshot,
  offlineStorage,
} from "../services/offlineStorage";
import {
  clearOfflineShellCache,
  getNotificationPermission,
  getNotificationPermissionAsync,
  hasActiveBackgroundPush,
  isDocumentHidden,
  registerBackgroundPushAsync,
  requestNotificationPermission,
  showBrowserNotification,
  unregisterBackgroundPushAsync,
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
  DeviceKeyInfo,
  DiscoverContact,
  E2eeKeyEnvelope,
  FileTransferItem,
  LinkPreview,
  Message,
  MessageAttachment,
  OfflineMessageSearchHit,
  PendingConnectionRequest,
  PreKeyBundleInfo,
  UserProfile,
  UserSession,
} from "../types";

export type CookieConsent = "accepted" | "essential" | null;

interface AuthDraft {
  authMethod: "email" | "phone";
  country: CountryCode;
  phoneNumber: string;
  email: string;
  otp: string[];
  fullName: string;
  username: string;
}

export interface PeerSafetyStatus {
  peerId: string;
  safetyNumber: string;
  blocks: string[];
  fingerprintHash: string;
  qrPayload: string;
  verified: boolean;
  keyChanged: boolean;
  verifiedAt?: string;
  peerDeviceKeys: string[];
}

interface AppState {
  onboardingSlide: number;
  setOnboardingSlide: (slide: number) => void;

  authDraft: AuthDraft;
  setAuthMethod: (method: "email" | "phone") => void;
  setAuthCountry: (country: CountryCode) => void;
  setAuthPhone: (phone: string) => void;
  setAuthEmail: (email: string) => void;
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
  ) => Promise<{ ok: boolean; error?: string; pending?: boolean }>;
  uploadAvatar: (
    file: Blob,
    mimeType?: string
  ) => Promise<{ ok: boolean; avatarUrl?: string; error?: string }>;
  removeAvatar: () => Promise<{ ok: boolean; error?: string }>;

  sessions: UserSession[];
  blockedUsers: BlockedUser[];
  loadSessions: () => Promise<void>;
  revokeSession: (sessionId: string) => Promise<boolean>;
  revokeOtherSessions: () => Promise<void>;
  loadBlockedUsers: () => Promise<void>;
  blockUser: (userId: string) => Promise<{ ok: boolean; error?: string }>;
  unblockUser: (userId: string) => Promise<{ ok: boolean; error?: string }>;

  isOnline: boolean;
  isSyncingOutbox: boolean;
  lastSyncedAt: string | null;
  outboxQueue: OfflineQueueItem[];
  flushOutboxQueue: () => Promise<void>;

  e2eeReady: boolean;
  hasKeyBackup: boolean | null;
  needsKeyRestore: boolean;
  keyBackupPromptDismissed: boolean;
  dismissKeyBackupPrompt: () => void;
  ensureE2eeSetup: () => Promise<void>;
  setupKeyBackupPin: (
    pin: string
  ) => Promise<{ ok: boolean; error?: string }>;
  restoreKeyBackupPin: (
    pin: string
  ) => Promise<{ ok: boolean; error?: string }>;
  peerSafetyByUser: Record<string, PeerSafetyStatus>;
  refreshPeerSafetyNumber: (peerId: string) => Promise<PeerSafetyStatus | null>;
  verifyPeerSafetyNumber: (peerId: string) => Promise<PeerSafetyStatus | null>;
  unverifyPeerSafetyNumber: (peerId: string) => Promise<void>;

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
  sendMessage: (
    chatId: string,
    text: string,
    existingClientMsgId?: string,
    opts?: {
      replyToId?: string;
      attachment?: MessageAttachment;
      linkPreview?: LinkPreview;
    }
  ) => void;
  sendAttachmentMessage: (
    chatId: string,
    params: {
      name: string;
      mimeType: string;
      rawBytes: Uint8Array;
      caption?: string;
      replyToId?: string;
      localUri?: string;
      durationMs?: number;
      waveform?: number[];
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  editMessage: (
    chatId: string,
    messageId: string,
    newText: string
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteMessage: (
    chatId: string,
    messageId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  toggleReaction: (
    chatId: string,
    messageId: string,
    emoji: string
  ) => Promise<void>;
  retryMessage: (chatId: string, clientMsgId: string) => void;
  setTyping: (chatId: string, isTyping: boolean) => void;
  clearChatMessages: (chatId: string) => Promise<void>;
  markChatRead: (chatId: string) => void;
  ensureConversationForContact: (contact: DiscoverContact) => Promise<string>;
  syncGroupSenderKeys: (chatId: string) => Promise<void>;
  createGroup: (params: {
    title: string;
    description?: string;
    avatar?: string;
    memberIds: string[];
  }) => Promise<{ ok: boolean; conversationId?: string; error?: string }>;
  updateGroupInfo: (
    chatId: string,
    patch: { title?: string; description?: string; avatar?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  addGroupMembers: (
    chatId: string,
    memberIds: string[]
  ) => Promise<{ ok: boolean; error?: string }>;
  updateGroupMemberRole: (
    chatId: string,
    userId: string,
    role: "admin" | "member"
  ) => Promise<{ ok: boolean; error?: string }>;
  removeGroupMember: (
    chatId: string,
    userId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  leaveGroup: (chatId: string) => Promise<{ ok: boolean; error?: string }>;

  discoverContacts: DiscoverContact[];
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
  highlightedMessageId: string | null;
  setHighlightedMessageId: (messageId: string | null) => void;
  searchOfflineMessages: (
    query: string,
    opts?: { conversationId?: string; limit?: number }
  ) => Promise<OfflineMessageSearchHit[]>;

  settings: AppSettings;
  toggleReadReceipts: () => void;
  toggleMessagePreviews: () => void;
  toggleLinkPreviews: () => void;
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
        linkPreviews: current.linkPreviews ?? true,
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
    const prev = existing[idx];
    const next = [...existing];
    if (
      incoming.e2eeLocked &&
      !prev.e2eeLocked &&
      prev.text &&
      !incoming.deletedAt
    ) {
      next[idx] = {
        ...incoming,
        text: prev.text,
        attachment: prev.attachment ?? incoming.attachment,
        linkPreview: prev.linkPreview ?? incoming.linkPreview,
        e2eeLocked: false,
      };
    } else {
      next[idx] = incoming;
    }
    return next;
  }
  return [...existing, incoming];
}

function prependMessageList(existing: Message[], older: Message[]): Message[] {
  const seenIds = new Set(existing.map((m) => m.id));
  const uniqueOlder = older.filter((m) => !seenIds.has(m.id));
  return [...uniqueOlder, ...existing];
}

function makeQueueId(): string {
  return `q-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatAttachmentPreview(att: MessageAttachment): string {
  return att.mimeType?.startsWith("audio/")
    ? "🎤 Voice note"
    : `📎 ${att.name}`;
}

const cachedDeviceKeysByUser = new Map<string, DeviceKeyInfo[]>();

async function decryptMessageForStore(
  userId: string,
  msg: Message
): Promise<Message> {
  let nextMsg = msg;
  if (msg.messageType === "system") {
    return { ...msg, e2eeLocked: false };
  }
  if (msg.deletedAt) {
    nextMsg = {
      ...msg,
      text: "Message deleted",
      ciphertext: undefined,
      nonce: undefined,
      keyEnvelopes: undefined,
      attachment: undefined,
      e2eeLocked: false,
    };
  } else if (
    msg.ciphertext &&
    msg.nonce &&
    msg.senderKeyId !== undefined &&
    msg.senderChainIter !== undefined &&
    msg.senderSignature &&
    msg.conversationId
  ) {
    const res = await decryptGroupMessageWithSenderKey(
      userId,
      msg.conversationId,
      msg
    );
    if (res.ok) {
      nextMsg = {
        ...msg,
        text: res.content.text,
        attachment: res.content.attachment ?? msg.attachment,
        linkPreview: res.content.linkPreview ?? msg.linkPreview,
        e2eeLocked: false,
      };
    } else {
      nextMsg = {
        ...msg,
        text: "Encrypted message — waiting for group sender key",
        e2eeLocked: true,
      };
    }
  } else if (msg.ciphertext && msg.nonce && msg.keyEnvelopes) {
    const res = await decryptMessageEnvelope(userId, msg);
    if (res.ok) {
      nextMsg = {
        ...msg,
        text: res.content.text,
        attachment: res.content.attachment ?? msg.attachment,
        linkPreview: res.content.linkPreview ?? msg.linkPreview,
        e2eeLocked: false,
      };
    } else {
      nextMsg = {
        ...msg,
        text: "Encrypted message — restore your Recovery PIN to read",
        e2eeLocked: true,
      };
    }
  }

  if (nextMsg.replyTo && !nextMsg.replyTo.deletedAt) {
    const r = nextMsg.replyTo;
    if (r.ciphertext && r.nonce && r.keyEnvelopes) {
      const replyRes = await decryptMessageEnvelope(userId, r);
      if (replyRes.ok) {
        nextMsg = {
          ...nextMsg,
          replyTo: { ...r, text: replyRes.content.text || "Attachment" },
        };
      } else {
        nextMsg = {
          ...nextMsg,
          replyTo: { ...r, text: "Encrypted message" },
        };
      }
    }
  }

  return nextMsg;
}

async function fetchPreKeyBundlesForEncryption(
  myUserId: string,
  peerId?: string
): Promise<{
  bundles: PreKeyBundleInfo[];
  fallbackDevices: DeviceKeyInfo[];
}> {
  const bundles: PreKeyBundleInfo[] = [];
  const fallbackDevices: DeviceKeyInfo[] = [];
  const targets = peerId && peerId !== myUserId ? [myUserId, peerId] : [myUserId];

  for (const uid of targets) {
    try {
      const userBundles = await apiService.fetchUserPreKeyBundles(uid);
      bundles.push(...userBundles);
      cachedDeviceKeysByUser.set(
        uid,
        userBundles.map((b) => ({
          id: b.deviceKeyId,
          userId: b.userId,
          sessionId: b.sessionId,
          publicKey: b.identityKey,
          identitySignKey: b.identitySignKey || undefined,
          signedPreKeyId: b.signedPreKey?.keyId,
          signedPreKeyPub: b.signedPreKey?.publicKey,
          signedPreKeySig: b.signedPreKey?.signature,
          keyAlgorithm: "x25519",
          createdAt: new Date().toISOString(),
        }))
      );
    } catch {
      const cached = cachedDeviceKeysByUser.get(uid);
      if (cached) {
        fallbackDevices.push(...cached);
      }
    }
  }
  return { bundles, fallbackDevices };
}

async function ensureGroupSenderKeyDistributed(params: {
  myUserId: string;
  sessionId: string;
  conversation: Conversation;
}): Promise<number> {
  const epoch = params.conversation.senderKeyEpoch || 1;
  const { record } = await createOrGetMyGroupSenderKey({
    userId: params.myUserId,
    conversationId: params.conversation.id,
    senderSessionId: params.sessionId,
    epoch,
  });

  const memberIds =
    params.conversation.members && params.conversation.members.length > 0
      ? params.conversation.members.map((m) => m.id)
      : [params.myUserId];

  const bundlesByUser = new Map<string, PreKeyBundleInfo[]>();
  const allTargetSessionIds: string[] = [];

  await Promise.all(
    memberIds.map(async (uid) => {
      try {
        const userBundles = await apiService.fetchUserPreKeyBundles(uid);
        bundlesByUser.set(uid, userBundles);
        for (const b of userBundles) {
          if (b.sessionId && b.sessionId !== params.sessionId) {
            allTargetSessionIds.push(b.sessionId);
          }
        }
      } catch {
        // Skip unreachable member devices cleanly
      }
    })
  );

  const missingSessionIds = await getMissingSenderKeyRecipientSessions({
    userId: params.myUserId,
    conversationId: params.conversation.id,
    senderSessionId: params.sessionId,
    epoch,
    keyId: record.keyId,
    targetSessionIds: allTargetSessionIds,
  });

  if (missingSessionIds.length > 0) {
    const missingSet = new Set(missingSessionIds);
    const recipientTargets: Array<{
      userId: string;
      bundles: PreKeyBundleInfo[];
      fallbackDevices?: Array<{ sessionId: string; publicKey: string }>;
    }> = [];

    for (const [uid, bundles] of bundlesByUser.entries()) {
      const targetBundles = bundles.filter((b) => missingSet.has(b.sessionId));
      if (targetBundles.length === 0) continue;
      const preKeyBundles = targetBundles.filter(
        (b) => b.signedPreKey && b.identitySignKey
      );
      const fallbackDevices = targetBundles
        .filter((b) => !b.signedPreKey || !b.identitySignKey)
        .map((b) => ({ sessionId: b.sessionId, publicKey: b.identityKey }));
      recipientTargets.push({
        userId: uid,
        bundles: preKeyBundles,
        fallbackDevices,
      });
    }

    const distributions = await encryptSenderKeyDistributionsForRecipients({
      userId: params.myUserId,
      senderSessionId: params.sessionId,
      record,
      recipientTargets,
    });

    if (distributions.length > 0) {
      await apiService.publishGroupSenderKeys(params.conversation.id, {
        senderSessionId: params.sessionId,
        epoch,
        keyId: record.keyId,
        distributions,
      });
      await markSenderKeyDistributedToSessions({
        userId: params.myUserId,
        conversationId: params.conversation.id,
        senderSessionId: params.sessionId,
        epoch,
        keyId: record.keyId,
        recipientSessionIds: distributions.map((d) => d.recipientSessionId),
      });
    }
  }

  return epoch;
}

async function buildEncryptedEnvelopeForChat(params: {
  myUserId: string;
  authToken: string | null;
  peerId?: string;
  conversation?: Conversation;
  text: string;
  attachment?: MessageAttachment;
  linkPreview?: LinkPreview;
}): Promise<{
  text?: string;
  ciphertext?: string;
  nonce?: string;
  senderDeviceId?: string;
  keyEnvelopes?: Record<string, E2eeKeyEnvelope>;
  senderKeyId?: number;
  senderChainIter?: number;
  senderSignature?: string;
}> {
  const sessionId = decodeJwtSessionId(params.authToken);
  if (!sessionId || !params.myUserId || params.myUserId === "me") {
    return { text: params.text };
  }

  const localKey = await ensureLocalDeviceKeypair(params.myUserId, sessionId);

  if (params.conversation?.isGroup) {
    const epoch = await ensureGroupSenderKeyDistributed({
      myUserId: params.myUserId,
      sessionId,
      conversation: params.conversation,
    });
    return encryptGroupMessageWithSenderKey({
      userId: params.myUserId,
      conversationId: params.conversation.id,
      senderSessionId: sessionId,
      epoch,
      text: params.text,
      attachment: params.attachment,
      linkPreview: params.linkPreview,
    });
  }
  const { bundles, fallbackDevices } = await fetchPreKeyBundlesForEncryption(
    params.myUserId,
    params.peerId
  );

  const hasPeerDevice = params.peerId
    ? bundles.some((b) => b.userId === params.peerId) ||
      fallbackDevices.some((d) => d.userId === params.peerId)
    : false;

  // Fall back to legacy plaintext only if peer has not registered any E2EE device key yet and there is no attachment
  if (params.peerId && !hasPeerDevice && !params.attachment) {
    return { text: params.text };
  }

  const hasPreKeysForRatchet = bundles.some(
    (b) => b.sessionId !== sessionId && Boolean(b.signedPreKey && b.identitySignKey)
  );
  if (hasPreKeysForRatchet) {
    return encryptMessageWithRatchetForDevices({
      myUserId: params.myUserId,
      mySessionId: sessionId,
      text: params.text,
      attachment: params.attachment,
      linkPreview: params.linkPreview,
      recipientBundles: bundles,
      fallbackDevices: [
        ...fallbackDevices.map((d) => ({
          sessionId: d.sessionId,
          publicKey: d.publicKey,
        })),
        { sessionId: localKey.sessionId, publicKey: localKey.publicKey },
      ],
    });
  }

  const targetDevices = [
    ...bundles.map((b) => ({ sessionId: b.sessionId, publicKey: b.identityKey })),
    ...fallbackDevices.map((d) => ({
      sessionId: d.sessionId,
      publicKey: d.publicKey,
    })),
    { sessionId: localKey.sessionId, publicKey: localKey.publicKey },
  ];

  return encryptMessageForDevices({
    text: params.text,
    attachment: params.attachment,
    linkPreview: params.linkPreview,
    senderDeviceId: sessionId,
    recipientDevices: targetDevices,
  });
}

function reconcilePendingMessages(
  messagesByChat: Record<string, Message[]>,
  outbox: OfflineQueueItem[]
): Record<string, Message[]> {
  const next: Record<string, Message[]> = { ...messagesByChat };
  for (const item of outbox) {
    if (item.type !== "send_message") continue;
    const list = next[item.chatId] ?? [];
    const idx = list.findIndex(
      (m) => m.clientMsgId === item.clientMsgId || m.id === item.clientMsgId
    );
    const createdDate = new Date(item.createdAt);
    const timeStr = Number.isNaN(createdDate.getTime())
      ? "Pending"
      : createdDate.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
    if (idx >= 0) {
      const updated = [...list];
      if (updated[idx].status === "sending" || updated[idx].status === "failed") {
        updated[idx] = { ...updated[idx], status: "pending", errorMessage: undefined };
      }
      next[item.chatId] = updated;
    } else {
      next[item.chatId] = [
        ...list,
        {
          id: item.clientMsgId,
          conversationId: item.chatId,
          senderId: "me",
          clientMsgId: item.clientMsgId,
          text: item.text,
          timestamp: timeStr,
          createdAt: item.createdAt,
          isOwn: true,
          status: "pending",
        },
      ];
    }
  }
  return next;
}

function saveSnapshotFromState(
  state: AppState,
  lastSyncedAtOverride?: string
): void {
  if (!state.isAuthenticated || !state.profile?.id || state.profile.id === "me") {
    return;
  }
  const snapshot: OfflineSnapshot = {
    userId: state.profile.id,
    authToken: state.authToken,
    profile: state.profile,
    settings: state.settings,
    conversations: state.conversations,
    messagesByChat: state.messagesByChat,
    messageHasMoreByChat: state.messageHasMoreByChat,
    messageCursorByChat: state.messageCursorByChat,
    discoverContacts: state.discoverContacts,
    pendingConnections: state.pendingConnections,
    sessions: state.sessions,
    blockedUsers: state.blockedUsers,
    lastSyncedAt:
      lastSyncedAtOverride ?? state.lastSyncedAt ?? new Date().toISOString(),
  };
  offlineStorage.saveSnapshot(snapshot);
}

export const useAppStore = create<AppState>((set, get) => ({
  onboardingSlide: 0,
  setOnboardingSlide: (slide) => {
    cookies.set(COOKIE_KEYS.onboardingSlide, String(slide));
    set({ onboardingSlide: slide });
  },

  authDraft: {
    authMethod: "email",
    country: COUNTRY_CODES[0],
    phoneNumber: "",
    email: "",
    otp: ["", "", "", "", "", ""],
    fullName: "",
    username: "",
  },
  setAuthMethod: (authMethod) =>
    set((state) => ({ authDraft: { ...state.authDraft, authMethod } })),
  setAuthCountry: (country) =>
    set((state) => ({ authDraft: { ...state.authDraft, country } })),
  setAuthPhone: (phoneNumber) =>
    set((state) => ({ authDraft: { ...state.authDraft, phoneNumber } })),
  setAuthEmail: (email) =>
    set((state) => ({ authDraft: { ...state.authDraft, email } })),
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
    await offlineStorage.initAsync();
    const savedToken =
      cookies.get(COOKIE_KEYS.authToken) ??
      (await offlineStorage.getAuthTokenAsync());
    const cachedSnapshot = await offlineStorage.loadSnapshotAsync();
    const cachedOutbox = await offlineStorage.loadOutboxAsync();
    const effectiveToken = savedToken ?? cachedSnapshot?.authToken ?? null;

    if (cachedSnapshot && effectiveToken) {
      const reconciledMessages = reconcilePendingMessages(
        cachedSnapshot.messagesByChat,
        cachedOutbox
      );
      set((state) => ({
        isAuthenticated: true,
        authHydrated: !networkMonitor.isOnline(),
        authToken: effectiveToken,
        profile: { ...CURRENT_USER, ...cachedSnapshot.profile },
        settings: cachedSnapshot.settings ?? state.settings,
        conversations: cachedSnapshot.conversations ?? [],
        messagesByChat: reconciledMessages,
        messageHasMoreByChat: cachedSnapshot.messageHasMoreByChat ?? {},
        messageCursorByChat: cachedSnapshot.messageCursorByChat ?? {},
        discoverContacts: cachedSnapshot.discoverContacts ?? [],
        pendingConnections: cachedSnapshot.pendingConnections ?? {
          incoming: [],
          outgoing: [],
        },
        sessions: cachedSnapshot.sessions ?? [],
        blockedUsers: cachedSnapshot.blockedUsers ?? [],
        outboxQueue: cachedOutbox,
        lastSyncedAt: cachedSnapshot.lastSyncedAt ?? null,
        isOnline: networkMonitor.isOnline(),
      }));
    }

    if (!effectiveToken) {
      set({
        isAuthenticated: false,
        authHydrated: true,
        authToken: null,
        isOnline: networkMonitor.isOnline(),
      });
      return;
    }

    if (!networkMonitor.isOnline()) {
      if (cachedSnapshot) {
        return;
      }
      set({
        isAuthenticated: false,
        authHydrated: true,
        authToken: null,
        isOnline: false,
      });
      return;
    }

    try {
      const { user } = await apiService.getMe(effectiveToken);
      cookies.set(COOKIE_KEYS.authToken, effectiveToken);
      offlineStorage.setAuthToken(effectiveToken);
      cookies.set(COOKIE_KEYS.displayName, user.name);
      cookies.set(COOKIE_KEYS.username, user.username);
      set((state) => ({
        isAuthenticated: true,
        authHydrated: true,
        authToken: effectiveToken,
        isOnline: true,
        profile: { ...CURRENT_USER, ...user },
        settings: resolveSyncedSettings(user, state.settings),
        outboxQueue: cachedOutbox,
      }));
      saveSnapshotFromState(get());
      socketService.connect(effectiveToken);
      void get().ensureE2eeSetup();
      void getNotificationPermissionAsync().then((perm) => {
        if (perm === "granted" && cookies.get(COOKIE_KEYS.browserNotifications) !== "false") {
          set({ browserNotificationsEnabled: true });
          void registerBackgroundPushAsync();
        }
      });
      await get().flushOutboxQueue();
      void get().loadChatData();
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.status === 401 || err.status === 403)
      ) {
        cookies.remove(COOKIE_KEYS.authToken);
        offlineStorage.clearAll();
        socketService.disconnect();
        set({
          isAuthenticated: false,
          authHydrated: true,
          authToken: null,
          outboxQueue: [],
          conversations: [],
          messagesByChat: {},
          discoverContacts: [],
        });
        return;
      }

      if (cachedSnapshot && isTransientOfflineError(err)) {
        set({
          isAuthenticated: true,
          authHydrated: true,
          authToken: effectiveToken,
          isOnline: false,
        });
        return;
      }

      socketService.disconnect();
      set({ isAuthenticated: false, authHydrated: true, authToken: null });
    }
  },

  requestOtp: async (mode, targetOverride) => {
    const { authDraft } = get();
    const isEmail = authDraft.authMethod === "email";
    const payload = isEmail
      ? { email: targetOverride ?? authDraft.email, mode }
      : {
          countryCode: authDraft.country.code,
          phone: targetOverride ?? authDraft.phoneNumber,
          mode,
        };
    set({ authLoading: true, authError: null });
    try {
      const res = await apiService.requestOtp(payload);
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

  loginWithOtp: async (targetOverride, otpOverride) => {
    const { authDraft } = get();
    const isEmail = authDraft.authMethod === "email";
    const code = (otpOverride ?? authDraft.otp).join("");
    const payload = isEmail
      ? { email: targetOverride ?? authDraft.email, code }
      : {
          countryCode: authDraft.country.code,
          phone: targetOverride ?? authDraft.phoneNumber,
          code,
        };
    set({ authLoading: true, authError: null });
    try {
      const { user, token } = await apiService.loginWithOtp(payload);
      cookies.set(COOKIE_KEYS.authToken, token);
      offlineStorage.setAuthToken(token);
      cookies.set(COOKIE_KEYS.displayName, user.name);
      cookies.set(COOKIE_KEYS.username, user.username);
      set((state) => ({
        authLoading: false,
        isAuthenticated: true,
        authHydrated: true,
        authToken: token,
        isOnline: true,
        demoOtpHint: null,
        profile: { ...CURRENT_USER, ...user },
        settings: resolveSyncedSettings(user, state.settings),
      }));
      saveSnapshotFromState(get());
      socketService.connect(token);
      void get().ensureE2eeSetup();
      if (get().browserNotificationsEnabled) {
        void registerBackgroundPushAsync();
      }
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

  verifyRegisterStep1: async (targetOverride, otpOverride) => {
    const { authDraft } = get();
    const isEmail = authDraft.authMethod === "email";
    const code = (otpOverride ?? authDraft.otp).join("");
    const payload = isEmail
      ? { email: targetOverride ?? authDraft.email, code }
      : {
          countryCode: authDraft.country.code,
          phone: targetOverride ?? authDraft.phoneNumber,
          code,
        };
    set({ authLoading: true, authError: null });
    try {
      const res = await apiService.verifyRegisterOtp(payload);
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
      offlineStorage.setAuthToken(token);
      cookies.set(COOKIE_KEYS.displayName, user.name);
      cookies.set(COOKIE_KEYS.username, user.username);
      set((state) => ({
        authLoading: false,
        isAuthenticated: true,
        authHydrated: true,
        authToken: token,
        isOnline: true,
        registrationToken: null,
        authDraft: { ...state.authDraft, fullName, username },
        profile: { ...CURRENT_USER, ...user },
        settings: resolveSyncedSettings(user, state.settings),
      }));
      saveSnapshotFromState(get());
      socketService.connect(token);
      void get().ensureE2eeSetup();
      if (get().browserNotificationsEnabled) {
        void registerBackgroundPushAsync();
      }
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
    const prevUserId = get().profile?.id;
    await unregisterBackgroundPushAsync().catch(() => {});
    try {
      await apiService.logout();
    } catch {
      // Clear local session regardless of network state
    }
    socketService.disconnect();
    cookies.remove(COOKIE_KEYS.authToken);
    offlineStorage.clearAll();
    void clearOfflineShellCache();
    if (prevUserId && prevUserId !== "me") {
      void clearKeyVault(prevUserId);
    }
    set({
      isAuthenticated: false,
      authHydrated: true,
      authToken: null,
      registrationToken: null,
      demoOtpHint: null,
      authError: null,
      e2eeReady: false,
      hasKeyBackup: null,
      needsKeyRestore: false,
      keyBackupPromptDismissed: false,
      wsConnected: false,
      isSyncingOutbox: false,
      lastSyncedAt: null,
      outboxQueue: [],
      activeChatId: null,
      conversations: [],
      messagesByChat: {},
      messageHasMoreByChat: {},
      messageCursorByChat: {},
      loadingMoreByChat: {},
      discoverContacts: [],
      sessions: [],
      blockedUsers: [],
      peerSafetyByUser: {},
    });
  },

  profile: CURRENT_USER,
  updateProfile: async (patch) => {
    const { isAuthenticated } = get();
    const applyOptimisticProfile = (pending: boolean) => {
      set((state) => {
        const nextProfile = { ...state.profile, ...patch };
        cookies.set(COOKIE_KEYS.displayName, nextProfile.name);
        cookies.set(COOKIE_KEYS.username, nextProfile.username);
        return { profile: nextProfile };
      });
      saveSnapshotFromState(get());
      if (pending) {
        const cleanPatch = {
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.username !== undefined ? { username: patch.username } : {}),
          ...(patch.bio !== undefined ? { bio: patch.bio } : {}),
          ...(patch.avatar !== undefined ? { avatar: patch.avatar } : {}),
        };
        const nextQueue: OfflineQueueItem[] = [
          ...get().outboxQueue.filter((q) => q.type !== "update_profile"),
          {
            id: makeQueueId(),
            type: "update_profile",
            patch: cleanPatch,
            createdAt: new Date().toISOString(),
            attempts: 0,
          },
        ];
        offlineStorage.saveOutbox(nextQueue);
        set({ outboxQueue: nextQueue });
      }
    };

    if (isAuthenticated) {
      if (!networkMonitor.isOnline()) {
        applyOptimisticProfile(true);
        return { ok: true, pending: true };
      }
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
        saveSnapshotFromState(get());
        return { ok: true };
      } catch (err) {
        if (isTransientOfflineError(err)) {
          applyOptimisticProfile(true);
          return { ok: true, pending: true };
        }
        return {
          ok: false,
          error:
            err instanceof Error ? err.message : "Failed to update profile",
        };
      }
    }
    applyOptimisticProfile(false);
    return { ok: true };
  },

  uploadAvatar: async (file, mimeType) => {
    if (!get().isAuthenticated) {
      return { ok: false, error: "Sign in to upload a profile picture." };
    }
    if (!networkMonitor.isOnline()) {
      return { ok: false, error: "Connect to the internet to upload a photo." };
    }
    try {
      const { user, avatarUrl } = await apiService.uploadAvatar(file, mimeType);
      set((state) => ({ profile: { ...state.profile, ...user } }));
      saveSnapshotFromState(get());
      return { ok: true, avatarUrl };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to upload profile picture",
      };
    }
  },

  removeAvatar: async () => {
    if (!get().isAuthenticated) {
      return { ok: false, error: "Sign in to remove your profile picture." };
    }
    if (!networkMonitor.isOnline()) {
      return { ok: false, error: "Connect to the internet to update your photo." };
    }
    try {
      const { user } = await apiService.deleteAvatar();
      set((state) => ({ profile: { ...state.profile, ...user } }));
      saveSnapshotFromState(get());
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to remove profile picture",
      };
    }
  },

  sessions: [],
  blockedUsers: [],
  loadSessions: async () => {
    if (!get().isAuthenticated || !networkMonitor.isOnline()) return;
    try {
      const sessions = await apiService.fetchSessions();
      set((state) => ({
        sessions,
        profile: { ...state.profile, activeSessionsCount: sessions.length },
      }));
      saveSnapshotFromState(get());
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
      saveSnapshotFromState(get());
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
    if (!get().isAuthenticated || !networkMonitor.isOnline()) return;
    try {
      const blockedUsers = await apiService.fetchBlockedUsers();
      set((state) => ({
        blockedUsers,
        profile: { ...state.profile, blockedCount: blockedUsers.length },
      }));
      saveSnapshotFromState(get());
    } catch {
      // Ignore transient errors
    }
  },
  blockUser: async (userId) => {
    const enqueueBlock = () => {
      set((state) => {
        const conv = state.conversations.find((c) => c.peerId === userId);
        const contact = state.discoverContacts.find((c) => c.id === userId);
        const alreadyBlocked = state.blockedUsers.some((u) => u.id === userId);
        const nextBlocked = alreadyBlocked
          ? state.blockedUsers
          : [
              {
                id: userId,
                name: conv?.name || contact?.name || "Blocked User",
                username: conv?.username || contact?.username || "@user",
                avatar: conv?.avatar || contact?.avatar || "",
                blockedAt: new Date().toISOString(),
              },
              ...state.blockedUsers,
            ];
        return {
          blockedUsers: nextBlocked,
          profile: { ...state.profile, blockedCount: nextBlocked.length },
          conversations: state.conversations.map((c) =>
            c.peerId === userId ? { ...c, isBlockedByMe: true } : c
          ),
          discoverContacts: state.discoverContacts.filter((c) => c.id !== userId),
        };
      });
      const nextQueue: OfflineQueueItem[] = [
        ...get().outboxQueue.filter(
          (q) =>
            !(
              (q.type === "block_user" || q.type === "unblock_user") &&
              q.userId === userId
            )
        ),
        {
          id: makeQueueId(),
          type: "block_user",
          userId,
          createdAt: new Date().toISOString(),
          attempts: 0,
        },
      ];
      offlineStorage.saveOutbox(nextQueue);
      set({ outboxQueue: nextQueue });
      saveSnapshotFromState(get());
    };

    if (!networkMonitor.isOnline()) {
      enqueueBlock();
      return { ok: true };
    }
    try {
      const res = await apiService.blockUser(userId);
      set((state) => ({
        profile: { ...state.profile, blockedCount: res.blockedCount },
        conversations: state.conversations.map((c) =>
          c.peerId === userId ? { ...c, isBlockedByMe: true } : c
        ),
        discoverContacts: state.discoverContacts.filter((c) => c.id !== userId),
      }));
      saveSnapshotFromState(get());
      void get().loadBlockedUsers();
      return { ok: true };
    } catch (err) {
      if (isTransientOfflineError(err)) {
        enqueueBlock();
        return { ok: true };
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to block user",
      };
    }
  },
  unblockUser: async (userId) => {
    const enqueueUnblock = () => {
      set((state) => {
        const nextBlocked = state.blockedUsers.filter((u) => u.id !== userId);
        return {
          blockedUsers: nextBlocked,
          profile: { ...state.profile, blockedCount: nextBlocked.length },
          conversations: state.conversations.map((c) =>
            c.peerId === userId ? { ...c, isBlockedByMe: false } : c
          ),
        };
      });
      const nextQueue: OfflineQueueItem[] = [
        ...get().outboxQueue.filter(
          (q) =>
            !(
              (q.type === "block_user" || q.type === "unblock_user") &&
              q.userId === userId
            )
        ),
        {
          id: makeQueueId(),
          type: "unblock_user",
          userId,
          createdAt: new Date().toISOString(),
          attempts: 0,
        },
      ];
      offlineStorage.saveOutbox(nextQueue);
      set({ outboxQueue: nextQueue });
      saveSnapshotFromState(get());
    };

    if (!networkMonitor.isOnline()) {
      enqueueUnblock();
      return { ok: true };
    }
    try {
      const res = await apiService.unblockUser(userId);
      set((state) => ({
        profile: { ...state.profile, blockedCount: res.blockedCount },
        blockedUsers: state.blockedUsers.filter((u) => u.id !== userId),
        conversations: state.conversations.map((c) =>
          c.peerId === userId ? { ...c, isBlockedByMe: false } : c
        ),
      }));
      saveSnapshotFromState(get());
      void get().loadChatData();
      return { ok: true };
    } catch (err) {
      if (isTransientOfflineError(err)) {
        enqueueUnblock();
        return { ok: true };
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to unblock user",
      };
    }
  },

  isOnline: networkMonitor.isOnline(),
  isSyncingOutbox: false,
  lastSyncedAt: null,
  outboxQueue: offlineStorage.loadOutbox(),

  e2eeReady: false,
  hasKeyBackup: null,
  needsKeyRestore: false,
  keyBackupPromptDismissed: false,
  dismissKeyBackupPrompt: () => set({ keyBackupPromptDismissed: true }),
  peerSafetyByUser: {},

  ensureE2eeSetup: async () => {
    const { isAuthenticated, profile, authToken } = get();
    if (!isAuthenticated || !profile?.id || profile.id === "me") return;
    const sessionId = decodeJwtSessionId(authToken);
    if (!sessionId) return;

    try {
      const localKey = await ensureLocalDeviceKeypair(profile.id, sessionId);
      set({ e2eeReady: true });

      if (networkMonitor.isOnline()) {
        const preKeyPayload = getDevicePreKeyUploadPayload(localKey);
        await apiService
          .registerDeviceKey(localKey.publicKey, "x25519", preKeyPayload)
          .catch(() => {});

        const countRes = await apiService
          .getRemainingPreKeyCount()
          .catch(() => null);
        if (countRes && countRes.availableCount < 10) {
          const extraOpks = await generateAdditionalOneTimePreKeys(
            profile.id,
            sessionId,
            20
          );
          if (extraOpks.length > 0) {
            await apiService
              .uploadPreKeyBundle({
                identitySignKey: localKey.signPublicKey,
                signedPreKey: preKeyPayload.signedPreKey,
                oneTimePreKeys: extraOpks,
              })
              .catch(() => {});
          }
        }

        const backup = await apiService.fetchKeyBackup().catch(() => null);
        const allLocal = await getAllLocalPrivateKeys(profile.id);
        const hasMultipleOrRestored = Object.keys(allLocal).length > 1;
        set({
          hasKeyBackup: Boolean(backup),
          needsKeyRestore: Boolean(backup) && !hasMultipleOrRestored,
        });
      }
    } catch {
      // Non-fatal; device key generation retried on next hydration
    }
  },

  refreshPeerSafetyNumber: async (peerId) => {
    const { profile, isAuthenticated } = get();
    if (!isAuthenticated || !profile?.id || profile.id === "me" || !peerId) {
      return null;
    }
    try {
      let myKeys: DeviceKeyInfo[] = cachedDeviceKeysByUser.get(profile.id) || [];
      let peerKeys: DeviceKeyInfo[] = cachedDeviceKeysByUser.get(peerId) || [];
      if (networkMonitor.isOnline()) {
        const [mine, theirs] = await Promise.all([
          apiService.fetchUserDeviceKeys(profile.id).catch(() => myKeys),
          apiService.fetchUserDeviceKeys(peerId).catch(() => peerKeys),
        ]);
        myKeys = mine;
        peerKeys = theirs;
        cachedDeviceKeysByUser.set(profile.id, myKeys);
        cachedDeviceKeysByUser.set(peerId, peerKeys);
      }
      if (peerKeys.length === 0) return null;

      const computed = computeSafetyNumber({
        myUserId: profile.id,
        myDeviceKeys: myKeys.map((k) => k.publicKey),
        peerUserId: peerId,
        peerDeviceKeys: peerKeys.map((k) => k.publicKey),
      });
      const verifiedRecord = await getVerifiedPeerRecord(profile.id, peerId);
      const isVerified =
        Boolean(verifiedRecord) &&
        verifiedRecord?.safetyNumber === computed.safetyNumber;
      const keyChanged =
        Boolean(verifiedRecord) &&
        verifiedRecord?.safetyNumber !== computed.safetyNumber;

      const status: PeerSafetyStatus = {
        peerId,
        safetyNumber: computed.safetyNumber,
        blocks: computed.blocks,
        fingerprintHash: computed.fingerprintHash,
        qrPayload: computed.qrPayload,
        verified: isVerified,
        keyChanged,
        verifiedAt: verifiedRecord?.verifiedAt,
        peerDeviceKeys: computed.peerSortedKeys,
      };
      set((state) => ({
        peerSafetyByUser: {
          ...state.peerSafetyByUser,
          [peerId]: status,
        },
      }));
      return status;
    } catch {
      return null;
    }
  },

  verifyPeerSafetyNumber: async (peerId) => {
    const { profile } = get();
    if (!profile?.id || profile.id === "me" || !peerId) return null;
    const current =
      get().peerSafetyByUser[peerId] ||
      (await get().refreshPeerSafetyNumber(peerId));
    if (!current) return null;

    const saved = await markPeerSafetyNumberVerified({
      userId: profile.id,
      peerId,
      safetyNumber: current.safetyNumber,
      fingerprintHash: current.fingerprintHash,
      devicePublicKeys: current.peerDeviceKeys,
    });
    const updated: PeerSafetyStatus = {
      ...current,
      verified: true,
      keyChanged: false,
      verifiedAt: saved.verifiedAt,
    };
    set((state) => ({
      peerSafetyByUser: {
        ...state.peerSafetyByUser,
        [peerId]: updated,
      },
    }));
    return updated;
  },

  unverifyPeerSafetyNumber: async (peerId) => {
    const { profile } = get();
    if (!profile?.id || profile.id === "me" || !peerId) return;
    await clearPeerVerification(profile.id, peerId);
    const current = get().peerSafetyByUser[peerId];
    if (current) {
      set((state) => ({
        peerSafetyByUser: {
          ...state.peerSafetyByUser,
          [peerId]: {
            ...current,
            verified: false,
            keyChanged: false,
            verifiedAt: undefined,
          },
        },
      }));
    }
  },

  setupKeyBackupPin: async (pin) => {
    const cleanPin = pin.trim();
    if (cleanPin.length < 4) {
      return { ok: false, error: "Recovery PIN must be at least 4 characters" };
    }
    const { profile } = get();
    if (!profile?.id || profile.id === "me") {
      return { ok: false, error: "Sign in before setting a Recovery PIN" };
    }
    try {
      const payload = await encryptKeyBackupWithPin(profile.id, cleanPin);
      await apiService.saveKeyBackup(payload);
      set({
        hasKeyBackup: true,
        needsKeyRestore: false,
        keyBackupPromptDismissed: true,
      });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error ? err.message : "Failed to save key backup",
      };
    }
  },

  restoreKeyBackupPin: async (pin) => {
    const cleanPin = pin.trim();
    if (!cleanPin) {
      return { ok: false, error: "Enter your Recovery PIN" };
    }
    const { profile } = get();
    if (!profile?.id || profile.id === "me") {
      return { ok: false, error: "Sign in first" };
    }
    try {
      const backup = await apiService.fetchKeyBackup();
      if (!backup) {
        return { ok: false, error: "No encrypted key backup found" };
      }
      const ok = await decryptKeyBackupWithPin(profile.id, cleanPin, backup);
      if (!ok) {
        return { ok: false, error: "Incorrect Recovery PIN" };
      }

      // Re-decrypt any cached locked messages across chats
      const state = get();
      const nextByChat: Record<string, Message[]> = {};
      for (const [chatId, list] of Object.entries(state.messagesByChat)) {
        nextByChat[chatId] = await Promise.all(
          list.map((m) => decryptMessageForStore(profile.id, m))
        );
      }
      set({
        messagesByChat: nextByChat,
        needsKeyRestore: false,
        hasKeyBackup: true,
      });
      saveSnapshotFromState(get());
      void get().loadChatData();
      if (state.activeChatId) {
        void get().loadConversationMessages(state.activeChatId);
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to restore backup",
      };
    }
  },
  flushOutboxQueue: async () => {
    const initial = get();
    if (
      initial.isSyncingOutbox ||
      !initial.isAuthenticated ||
      !networkMonitor.isOnline() ||
      initial.outboxQueue.length === 0
    ) {
      return;
    }

    set({ isSyncingOutbox: true });
    let syncedAny = false;
    const queueSnapshot = [...get().outboxQueue];

    try {
      for (const item of queueSnapshot) {
        if (!networkMonitor.isOnline() || !get().isAuthenticated) {
          break;
        }

        const removeItem = () => {
          const remaining = get().outboxQueue.filter((q) => q.id !== item.id);
          offlineStorage.saveOutbox(remaining);
          set({ outboxQueue: remaining });
        };

        const bumpAttempt = (errorMsg: string) => {
          const updated = get().outboxQueue.map((q) =>
            q.id === item.id
              ? { ...q, attempts: q.attempts + 1, lastError: errorMsg }
              : q
          );
          offlineStorage.saveOutbox(updated);
          set({ outboxQueue: updated });
        };

        try {
          if (item.type === "send_message") {
            set((state) => ({
              messagesByChat: {
                ...state.messagesByChat,
                [item.chatId]: (state.messagesByChat[item.chatId] ?? []).map(
                  (m) =>
                    m.clientMsgId === item.clientMsgId ||
                    m.id === item.clientMsgId
                      ? { ...m, status: "sending", errorMessage: undefined }
                      : m
                ),
              },
            }));

            const st = get();
            const conv = st.conversations.find((c) => c.id === item.chatId);
            const envelope = await buildEncryptedEnvelopeForChat({
              myUserId: st.profile.id,
              authToken: st.authToken,
              peerId: conv?.peerId,
              conversation: conv,
              text: item.text,
              linkPreview: item.linkPreview,
            });
            const savedRaw = await apiService.sendMessageHttp(
              item.chatId,
              {
                ...envelope,
                replyToId: item.replyToId,
                clientMsgId: item.clientMsgId,
              },
              item.clientMsgId
            );
            const saved = await decryptMessageForStore(st.profile.id, savedRaw);
            set((state) => ({
              messagesByChat: {
                ...state.messagesByChat,
                [item.chatId]: mergeMessageList(
                  state.messagesByChat[item.chatId] ?? [],
                  saved
                ),
              },
            }));
            removeItem();
            syncedAny = true;
          } else if (item.type === "send_attachment") {
            set((state) => ({
              messagesByChat: {
                ...state.messagesByChat,
                [item.chatId]: (state.messagesByChat[item.chatId] ?? []).map(
                  (m) =>
                    m.clientMsgId === item.clientMsgId ||
                    m.id === item.clientMsgId
                      ? { ...m, status: "sending", errorMessage: undefined }
                      : m
                ),
              },
            }));

            const st = get();
            const conv = st.conversations.find((c) => c.id === item.chatId);
            const rawBytes = base64ToRawBytes(item.rawBase64);
            const uploaded = await encryptAndUploadAttachment({
              rawBytes,
              name: item.fileName,
              mimeType: item.mimeType,
              durationMs: item.durationMs,
              waveform: item.waveform,
            });
            const envelope = await buildEncryptedEnvelopeForChat({
              myUserId: st.profile.id,
              authToken: st.authToken,
              peerId: conv?.peerId,
              conversation: conv,
              text: item.text,
              attachment: uploaded,
            });
            const savedRaw = await apiService.sendMessageHttp(
              item.chatId,
              {
                ...envelope,
                replyToId: item.replyToId,
                attachmentMeta: {
                  objectKey: uploaded.objectKey,
                  sizeBytes: uploaded.sizeBytes,
                },
                clientMsgId: item.clientMsgId,
              },
              item.clientMsgId
            );
            const saved = await decryptMessageForStore(st.profile.id, savedRaw);
            set((state) => ({
              messagesByChat: {
                ...state.messagesByChat,
                [item.chatId]: mergeMessageList(
                  state.messagesByChat[item.chatId] ?? [],
                  saved
                ),
              },
            }));
            removeItem();
            syncedAny = true;
          } else if (item.type === "edit_message") {
            const st = get();
            const conv = st.conversations.find((c) => c.id === item.chatId);
            const existingMsg = (st.messagesByChat[item.chatId] ?? []).find(
              (m) => m.id === item.messageId
            );
            const envelope = await buildEncryptedEnvelopeForChat({
              myUserId: st.profile.id,
              authToken: st.authToken,
              peerId: conv?.peerId,
              conversation: conv,
              text: item.text,
              attachment: existingMsg?.attachment,
              linkPreview: existingMsg?.linkPreview,
            });
            const savedRaw = await apiService.editMessageHttp(
              item.chatId,
              item.messageId,
              envelope
            );
            const saved = await decryptMessageForStore(st.profile.id, savedRaw);
            set((state) => ({
              messagesByChat: {
                ...state.messagesByChat,
                [item.chatId]: mergeMessageList(
                  state.messagesByChat[item.chatId] ?? [],
                  saved
                ),
              },
            }));
            removeItem();
            syncedAny = true;
          } else if (item.type === "delete_message") {
            const saved = await apiService.deleteMessageHttp(
              item.chatId,
              item.messageId
            );
            set((state) => ({
              messagesByChat: {
                ...state.messagesByChat,
                [item.chatId]: mergeMessageList(
                  state.messagesByChat[item.chatId] ?? [],
                  saved
                ),
              },
            }));
            removeItem();
            syncedAny = true;
          } else if (item.type === "toggle_reaction") {
            const res = await apiService.toggleReactionHttp(
              item.chatId,
              item.messageId,
              item.emoji,
              item.action
            );
            set((state) => ({
              messagesByChat: {
                ...state.messagesByChat,
                [item.chatId]: (state.messagesByChat[item.chatId] ?? []).map(
                  (m) =>
                    m.id === item.messageId
                      ? { ...m, reactions: res.reactions }
                      : m
                ),
              },
            }));
            removeItem();
            syncedAny = true;
          } else if (item.type === "mark_read") {
            await apiService.markConversationRead(
              item.chatId,
              item.sendReadReceipt
            );
            removeItem();
            syncedAny = true;
          } else if (item.type === "clear_chat") {
            await apiService.clearConversationMessages(item.chatId);
            removeItem();
            syncedAny = true;
          } else if (item.type === "update_profile") {
            const { user } = await apiService.updateMe(item.patch);
            cookies.set(COOKIE_KEYS.displayName, user.name);
            cookies.set(COOKIE_KEYS.username, user.username);
            set((state) => ({ profile: { ...state.profile, ...user } }));
            removeItem();
            syncedAny = true;
          } else if (item.type === "update_settings") {
            const { user } = await apiService.updateMe(item.patch);
            set((state) => ({
              profile: { ...state.profile, ...user },
              settings: resolveSyncedSettings(user, state.settings),
            }));
            removeItem();
            syncedAny = true;
          } else if (item.type === "connection_request") {
            await apiService.sendConnectionRequest(
              item.username
                ? { username: item.username }
                : { targetUserId: item.targetUserId }
            );
            removeItem();
            syncedAny = true;
          } else if (item.type === "connection_cancel") {
            await apiService.cancelConnectionRequest(item.requestId);
            removeItem();
            syncedAny = true;
          } else if (item.type === "connection_respond") {
            await apiService.respondToConnectionRequest(
              item.requestId,
              item.action
            );
            removeItem();
            syncedAny = true;
          } else if (item.type === "block_user") {
            const res = await apiService.blockUser(item.userId);
            set((state) => ({
              profile: { ...state.profile, blockedCount: res.blockedCount },
            }));
            removeItem();
            syncedAny = true;
          } else if (item.type === "unblock_user") {
            const res = await apiService.unblockUser(item.userId);
            set((state) => ({
              profile: { ...state.profile, blockedCount: res.blockedCount },
            }));
            removeItem();
            syncedAny = true;
          }
        } catch (err) {
          const errMsg =
            err instanceof Error ? err.message : "Failed to sync item";
          if (isTransientOfflineError(err)) {
            if (
              item.type === "send_message" ||
              item.type === "send_attachment"
            ) {
              set((state) => ({
                messagesByChat: {
                  ...state.messagesByChat,
                  [item.chatId]: (state.messagesByChat[item.chatId] ?? []).map(
                    (m) =>
                      m.clientMsgId === item.clientMsgId ||
                      m.id === item.clientMsgId
                        ? { ...m, status: "pending", errorMessage: undefined }
                        : m
                  ),
                },
              }));
            }
            bumpAttempt(errMsg);
            break;
          }

          // Permanent server rejection (e.g. 400/403/404) -> drop from queue
          if (
            item.type === "send_message" ||
            item.type === "send_attachment"
          ) {
            set((state) => ({
              messagesByChat: {
                ...state.messagesByChat,
                [item.chatId]: (state.messagesByChat[item.chatId] ?? []).map(
                  (m) =>
                    m.clientMsgId === item.clientMsgId ||
                    m.id === item.clientMsgId
                      ? { ...m, status: "failed", errorMessage: errMsg }
                      : m
                ),
              },
            }));
          }
          removeItem();
        }
      }
    } finally {
      set({ isSyncingOutbox: false });
      saveSnapshotFromState(get());
      if (syncedAny) {
        void get().loadChatData();
        const activeChatId = get().activeChatId;
        if (activeChatId) {
          void get().loadConversationMessages(activeChatId);
        }
      }
    }
  },

  wsConnected: false,
  chatLoading: false,
  activeChatId: null,
  setActiveChatId: (activeChatId) => {
    set({ activeChatId });
    if (activeChatId) {
      const conv = get().conversations.find((c) => c.id === activeChatId);
      if (conv?.peerId) {
        void get().refreshPeerSafetyNumber(conv.peerId);
      }
    }
  },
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
  highlightedMessageId: null,
  setHighlightedMessageId: (highlightedMessageId) =>
    set({ highlightedMessageId }),
  searchOfflineMessages: async (query, opts) => {
    const clean = query.trim();
    if (!clean) return [];
    const sqliteHits = await offlineStorage.searchMessages(clean, opts);
    if (sqliteHits.length > 0) return sqliteHits;

    // In-memory live store fallback (covers messages just sent before flush finishes)
    const state = get();
    const convMap = new Map(state.conversations.map((c) => [c.id, c]));
    const terms = clean.toLowerCase().split(/\s+/).filter(Boolean);
    const out: OfflineMessageSearchHit[] = [];
    const targetChats = opts?.conversationId
      ? [[opts.conversationId, state.messagesByChat[opts.conversationId] ?? []] as const]
      : Object.entries(state.messagesByChat);

    for (const [chatId, msgs] of targetChats) {
      const conv = convMap.get(chatId);
      for (let i = msgs.length - 1; i >= 0; i -= 1) {
        const m = msgs[i];
        if (m.deletedAt || m.e2eeLocked || m.messageType === "system") continue;
        const hay = `${m.text} ${m.linkPreview?.title || ""} ${
          m.linkPreview?.domain || ""
        }`.toLowerCase();
        if (terms.every((t) => hay.includes(t))) {
          out.push({
            messageId: m.id,
            conversationId: chatId,
            conversationName: conv?.name || "Conversation",
            isGroup: conv?.isGroup,
            senderName: m.senderName,
            isOwn: m.isOwn,
            text: m.text,
            timestamp: m.timestamp,
            createdAt: m.createdAt,
          });
          if (out.length >= (opts?.limit ?? 40)) return out;
        }
      }
    }
    return out;
  },
  pendingConnectUsername: null,
  setPendingConnectUsername: (pendingConnectUsername) =>
    set({ pendingConnectUsername }),
  postAuthRedirect: null,
  setPostAuthRedirect: (postAuthRedirect) =>
    set({ postAuthRedirect: sanitizeInternalRedirect(postAuthRedirect) }),

  loadChatData: async () => {
    if (!get().isAuthenticated || !networkMonitor.isOnline()) return;
    set({ chatLoading: true });
    try {
      const [rawConversations, discoverContacts, pendingConnections] =
        await Promise.all([
          apiService.fetchConversations(),
          apiService.fetchDiscoverContacts(),
          apiService.fetchPendingConnections(),
        ]);
      const myUserId = get().profile.id;
      const conversations = await Promise.all(
        rawConversations.map(async (conv) => {
          if (!conv.latestEnvelope) return conv;
          if (
            conv.isGroup &&
            conv.latestEnvelope.senderKeyId !== undefined &&
            conv.latestEnvelope.senderChainIter !== undefined &&
            conv.latestEnvelope.senderSignature
          ) {
            const decSk = await decryptGroupMessageWithSenderKey(
              myUserId,
              conv.id,
              conv.latestEnvelope
            );
            if (decSk.ok) {
              return {
                ...conv,
                lastMessage:
                  decSk.content.text ||
                  (decSk.content.attachment
                    ? formatAttachmentPreview(decSk.content.attachment)
                    : "Encrypted message"),
              };
            }
            const existingConv = get().conversations.find((c) => c.id === conv.id);
            if (existingConv && existingConv.lastMessage && existingConv.lastMessage !== "Encrypted message") {
              return { ...conv, lastMessage: existingConv.lastMessage };
            }
            return conv;
          }
          const dec = await decryptMessageEnvelope(myUserId, conv.latestEnvelope);
          if (dec.ok) {
            return {
              ...conv,
              lastMessage:
                dec.content.text ||
                (dec.content.attachment
                  ? formatAttachmentPreview(dec.content.attachment)
                  : "Encrypted message"),
            };
          }
          return conv;
        })
      );
      const nowIso = new Date().toISOString();
      set((state) => {
        const pendingByChat = new Map<string, Message[]>();
        for (const q of state.outboxQueue) {
          if (q.type !== "send_message" && q.type !== "send_attachment") continue;
          const msgs = state.messagesByChat[q.chatId] ?? [];
          const m = msgs.find(
            (msg) => msg.clientMsgId === q.clientMsgId || msg.id === q.clientMsgId
          );
          if (m) {
            pendingByChat.set(q.chatId, [...(pendingByChat.get(q.chatId) ?? []), m]);
          }
        }
        const mergedConvs = conversations.map((conv) => {
          const pendingForChat = pendingByChat.get(conv.id);
          if (pendingForChat && pendingForChat.length > 0) {
            const latestPending = pendingForChat[pendingForChat.length - 1];
            return {
              ...conv,
              lastMessage:
                latestPending.text ||
                (latestPending.attachment
                  ? formatAttachmentPreview(latestPending.attachment)
                  : conv.lastMessage),
              timestamp: latestPending.timestamp,
            };
          }
          return conv;
        });
        return {
          conversations: mergedConvs,
          discoverContacts,
          pendingConnections,
          chatLoading: false,
          lastSyncedAt: nowIso,
        };
      });
      saveSnapshotFromState(get(), nowIso);
    } catch {
      set({ chatLoading: false });
    }
  },

  loadConversationMessages: async (chatId) => {
    if (!get().isAuthenticated || !chatId || !networkMonitor.isOnline()) return;
    try {
      const targetConv = get().conversations.find((c) => c.id === chatId);
      if (targetConv?.isGroup) {
        await get().syncGroupSenderKeys(chatId);
      }
      const page = await apiService.fetchMessages(chatId, { limit: 30 });
      const myUserId = get().profile.id;
      const prevMessages = get().messagesByChat[chatId] ?? [];
      const prevById = new Map(prevMessages.map((m) => [m.id, m]));
      const prevByClient = new Map(
        prevMessages
          .filter((m) => Boolean(m.clientMsgId))
          .map((m) => [m.clientMsgId!, m])
      );
      const decryptedMessages = await Promise.all(
        page.messages.map(async (m) => {
          const dec = await decryptMessageForStore(myUserId, m);
          if (dec.e2eeLocked && !dec.deletedAt) {
            const cached =
              prevById.get(dec.id) ??
              (dec.clientMsgId ? prevByClient.get(dec.clientMsgId) : undefined);
            if (cached && !cached.e2eeLocked && cached.text) {
              return {
                ...dec,
                text: cached.text,
                attachment: cached.attachment ?? dec.attachment,
                e2eeLocked: false,
              };
            }
          }
          return dec;
        })
      );
      const hasLocked = decryptedMessages.some((m) => m.e2eeLocked);
      const nowIso = new Date().toISOString();
      set((state) => {
        const existingLocal = (state.messagesByChat[chatId] ?? []).filter(
          (m) =>
            m.status === "failed" ||
            m.status === "pending" ||
            m.status === "sending"
        );
        const serverIds = new Set(decryptedMessages.map((m) => m.id));
        const serverClientIds = new Set(
          decryptedMessages.map((m) => m.clientMsgId).filter(Boolean)
        );
        const merged = [
          ...decryptedMessages,
          ...existingLocal.filter(
            (m) =>
              !serverIds.has(m.id) &&
              !(m.clientMsgId && serverClientIds.has(m.clientMsgId))
          ),
        ];
        return {
          needsKeyRestore: hasLocked ? true : state.needsKeyRestore,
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
          lastSyncedAt: nowIso,
        };
      });
      saveSnapshotFromState(get(), nowIso);
    } catch {
      // Keep existing local messages on transient error
    }
  },

  loadEarlierMessages: async (chatId) => {
    const state = get();
    if (
      !state.isAuthenticated ||
      !networkMonitor.isOnline() ||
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
      const decryptedOlder = await Promise.all(
        page.messages.map((m) => decryptMessageForStore(get().profile.id, m))
      );
      set((prev) => ({
        messagesByChat: {
          ...prev.messagesByChat,
          [chatId]: prependMessageList(
            prev.messagesByChat[chatId] ?? [],
            decryptedOlder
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
      saveSnapshotFromState(get());
    } catch {
      set((prev) => ({
        loadingMoreByChat: { ...prev.loadingMoreByChat, [chatId]: false },
      }));
    }
  },

  sendMessage: (chatId, text, existingClientMsgId, opts) => {
    const trimmed = text.trim();
    const attachment = opts?.attachment;
    if (!trimmed && !attachment) return;

    const now = new Date();
    const timeStr = now.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    const clientMsgId =
      existingClientMsgId ||
      `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const offlineNow = !networkMonitor.isOnline();
    const existingList = get().messagesByChat[chatId] ?? [];
    const replyTarget = opts?.replyToId
      ? existingList.find((m) => m.id === opts.replyToId)
      : undefined;

    const optimisticMsg: Message = {
      id: clientMsgId,
      conversationId: chatId,
      senderId: get().profile.id,
      clientMsgId,
      text: trimmed,
      replyToId: opts?.replyToId,
      replyTo: replyTarget
        ? {
            id: replyTarget.id,
            senderId: replyTarget.senderId,
            isOwn: replyTarget.isOwn,
            text: replyTarget.text || "Attachment",
          }
        : undefined,
      attachment,
      attachmentMeta: attachment
        ? { objectKey: attachment.objectKey, sizeBytes: attachment.sizeBytes }
        : undefined,
      linkPreview: opts?.linkPreview,
      timestamp: timeStr,
      createdAt: now.toISOString(),
      isOwn: true,
      status: offlineNow ? "pending" : "sending",
    };

    const enqueuePendingMessage = (errorReason?: string) => {
      clearPendingMessageTimer(clientMsgId);
      set((state) => {
        const existingQueue = state.outboxQueue;
        const alreadyQueued = existingQueue.some(
          (q) =>
            (q.type === "send_message" || q.type === "send_attachment") &&
            q.clientMsgId === clientMsgId
        );
        const nextQueue: OfflineQueueItem[] = alreadyQueued
          ? existingQueue
          : [
              ...existingQueue,
              {
                id: makeQueueId(),
                type: "send_message",
                chatId,
                text: trimmed,
                replyToId: opts?.replyToId,
                linkPreview: opts?.linkPreview,
                clientMsgId,
                createdAt: now.toISOString(),
                attempts: 0,
                lastError: errorReason,
              },
            ];
        offlineStorage.saveOutbox(nextQueue);
        return {
          outboxQueue: nextQueue,
          messagesByChat: {
            ...state.messagesByChat,
            [chatId]: (state.messagesByChat[chatId] ?? []).map((m) =>
              m.clientMsgId === clientMsgId || m.id === clientMsgId
                ? { ...m, status: "pending", errorMessage: undefined }
                : m
            ),
          },
        };
      });
      saveSnapshotFromState(get());
    };

    const previewLabel =
      trimmed ||
      (attachment ? formatAttachmentPreview(attachment) : "Encrypted message");

    set((state) => {
      const existing = state.messagesByChat[chatId] ?? [];
      const targetConv = state.conversations.find((c) => c.id === chatId);
      const updatedConvs = targetConv
        ? [
            {
              ...targetConv,
              lastMessage: previewLabel,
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

    if (offlineNow) {
      enqueuePendingMessage("No internet connection");
      return;
    }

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
      saveSnapshotFromState(get());
    };

    const dispatchEncrypted = async () => {
      const st = get();
      const conv = st.conversations.find((c) => c.id === chatId);
      const envelope = await buildEncryptedEnvelopeForChat({
        myUserId: st.profile.id,
        authToken: st.authToken,
        peerId: conv?.peerId,
        conversation: conv,
        text: trimmed,
        attachment,
        linkPreview: opts?.linkPreview,
      });

      const payload = {
        ...envelope,
        replyToId: opts?.replyToId,
        attachmentMeta: attachment
          ? { objectKey: attachment.objectKey, sizeBytes: attachment.sizeBytes }
          : undefined,
        clientMsgId,
      };

      const sendViaHttpWithOfflineFallback = () => {
        void apiService
          .sendMessageHttp(chatId, payload, clientMsgId)
          .then(async (savedRaw) => {
            clearPendingMessageTimer(clientMsgId);
            const saved = await decryptMessageForStore(get().profile.id, savedRaw);
            set((state) => {
              const nextQueue = state.outboxQueue.filter(
                (q) =>
                  !(
                    (q.type === "send_message" || q.type === "send_attachment") &&
                    q.clientMsgId === clientMsgId
                  )
              );
              offlineStorage.saveOutbox(nextQueue);
              return {
                outboxQueue: nextQueue,
                messagesByChat: {
                  ...state.messagesByChat,
                  [chatId]: mergeMessageList(
                    state.messagesByChat[chatId] ?? [],
                    saved
                  ),
                },
              };
            });
            saveSnapshotFromState(get());
          })
          .catch((err) => {
            if (isTransientOfflineError(err)) {
              enqueuePendingMessage(
                err instanceof Error ? err.message : "Waiting for connection"
              );
              return;
            }
            markFailed(
              err instanceof Error
                ? err.message
                : "Failed to send. Tap to retry."
            );
          });
      };

      const sentOverWs = socketService.sendMessage(chatId, payload, clientMsgId);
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
              if (!networkMonitor.isOnline()) {
                enqueuePendingMessage("Connection lost");
              } else {
                sendViaHttpWithOfflineFallback();
              }
            }
          }, 6000)
        );
        return;
      }

      sendViaHttpWithOfflineFallback();
    };

    void dispatchEncrypted().catch((err) => {
      if (isTransientOfflineError(err)) {
        enqueuePendingMessage("Waiting for connection");
      } else {
        markFailed(
          err instanceof Error ? err.message : "Encryption failed. Tap to retry."
        );
      }
    });
  },

  sendAttachmentMessage: async (chatId, params) => {
    if (params.rawBytes.length === 0) {
      return { ok: false, error: "Selected file is empty" };
    }
    if (params.rawBytes.length > MAX_PERSISTENT_ATTACHMENT_BYTES) {
      return {
        ok: false,
        error: "File exceeds 25 MB. Use P2P WebRTC transfer for larger files.",
      };
    }

    const now = new Date();
    const timeStr = now.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    const clientMsgId = `att-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 7)}`;
    const caption = (params.caption || "").trim();

    const enqueueAttachment = () => {
      const optimisticMsg: Message = {
        id: clientMsgId,
        conversationId: chatId,
        senderId: get().profile.id,
        clientMsgId,
        text: caption,
        replyToId: params.replyToId,
        attachment: {
          objectKey: `pending:${clientMsgId}`,
          name: params.name,
          mimeType: params.mimeType,
          sizeBytes: params.rawBytes.length,
          fileKey: "",
          fileNonce: "",
          localUri: params.localUri,
          ...(params.durationMs !== undefined ? { durationMs: params.durationMs } : {}),
          ...(params.waveform && params.waveform.length > 0
            ? { waveform: params.waveform }
            : {}),
        },
        timestamp: timeStr,
        createdAt: now.toISOString(),
        isOwn: true,
        status: "pending",
      };

      const rawBase64 = rawBytesToBase64(params.rawBytes);
      set((state) => {
        const nextQueue: OfflineQueueItem[] = [
          ...state.outboxQueue,
          {
            id: makeQueueId(),
            type: "send_attachment",
            chatId,
            text: caption,
            replyToId: params.replyToId,
            clientMsgId,
            fileName: params.name,
            mimeType: params.mimeType,
            sizeBytes: params.rawBytes.length,
            rawBase64,
            ...(params.durationMs !== undefined ? { durationMs: params.durationMs } : {}),
            ...(params.waveform && params.waveform.length > 0
              ? { waveform: params.waveform }
              : {}),
            createdAt: now.toISOString(),
            attempts: 0,
            lastError: "Queued offline",
          },
        ];
        offlineStorage.saveOutbox(nextQueue);
        const targetConv = state.conversations.find((c) => c.id === chatId);
        const preview =
          caption ||
          (params.mimeType.startsWith("audio/")
            ? "🎤 Voice note"
            : `📎 ${params.name}`);
        return {
          outboxQueue: nextQueue,
          messagesByChat: {
            ...state.messagesByChat,
            [chatId]: mergeMessageList(
              state.messagesByChat[chatId] ?? [],
              optimisticMsg
            ),
          },
          conversations: targetConv
            ? [
                {
                  ...targetConv,
                  lastMessage: preview,
                  timestamp: timeStr,
                  unread: false,
                  unreadCount: 0,
                },
                ...state.conversations.filter((c) => c.id !== chatId),
              ]
            : state.conversations,
        };
      });
      saveSnapshotFromState(get());
    };

    if (!networkMonitor.isOnline()) {
      enqueueAttachment();
      return { ok: true };
    }

    try {
      const uploaded = await encryptAndUploadAttachment({
        rawBytes: params.rawBytes,
        name: params.name,
        mimeType: params.mimeType,
        durationMs: params.durationMs,
        waveform: params.waveform,
      });
      get().sendMessage(chatId, caption, clientMsgId, {
        replyToId: params.replyToId,
        attachment: { ...uploaded, localUri: params.localUri },
      });
      return { ok: true };
    } catch (err) {
      if (isTransientOfflineError(err)) {
        enqueueAttachment();
        return { ok: true };
      }
      return {
        ok: false,
        error:
          err instanceof Error ? err.message : "Could not upload attachment",
      };
    }
  },

  editMessage: async (chatId, messageId, newText) => {
    const trimmed = newText.trim();
    if (!trimmed) {
      return { ok: false, error: "Message text cannot be empty" };
    }

    const existingMsg = (get().messagesByChat[chatId] ?? []).find(
      (m) => m.id === messageId
    );
    if (!existingMsg) {
      return { ok: false, error: "Message not found" };
    }
    const editedAt = new Date().toISOString();

    set((state) => ({
      messagesByChat: {
        ...state.messagesByChat,
        [chatId]: (state.messagesByChat[chatId] ?? []).map((m) =>
          m.id === messageId ? { ...m, text: trimmed, editedAt } : m
        ),
      },
    }));
    saveSnapshotFromState(get());

    const enqueueEdit = () => {
      set((state) => {
        const nextQueue: OfflineQueueItem[] = [
          ...state.outboxQueue.filter(
            (q) => !(q.type === "edit_message" && q.messageId === messageId)
          ),
          {
            id: makeQueueId(),
            type: "edit_message",
            chatId,
            messageId,
            text: trimmed,
            createdAt: editedAt,
            attempts: 0,
          },
        ];
        offlineStorage.saveOutbox(nextQueue);
        return { outboxQueue: nextQueue };
      });
    };

    if (!networkMonitor.isOnline() || messageId.startsWith("c-") || messageId.startsWith("att-")) {
      enqueueEdit();
      return { ok: true };
    }

    try {
      const st = get();
      const conv = st.conversations.find((c) => c.id === chatId);
      const updatedRaw = await apiService.editMessageHttp(
        chatId,
        messageId,
        await buildEncryptedEnvelopeForChat({
          myUserId: st.profile.id,
          authToken: st.authToken,
          peerId: conv?.peerId,
          conversation: conv,
          text: trimmed,
          attachment: existingMsg.attachment,
        })
      );
      const updated = await decryptMessageForStore(st.profile.id, updatedRaw);
      set((state) => ({
        messagesByChat: {
          ...state.messagesByChat,
          [chatId]: mergeMessageList(
            state.messagesByChat[chatId] ?? [],
            updated
          ),
        },
      }));
      saveSnapshotFromState(get());
      return { ok: true };
    } catch (err) {
      if (isTransientOfflineError(err)) {
        enqueueEdit();
        return { ok: true };
      }
      // Revert optimistic edit on server rejection
      set((state) => ({
        messagesByChat: {
          ...state.messagesByChat,
          [chatId]: mergeMessageList(
            state.messagesByChat[chatId] ?? [],
            existingMsg
          ),
        },
      }));
      saveSnapshotFromState(get());
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Could not edit message",
      };
    }
  },

  deleteMessage: async (chatId, messageId) => {
    const existingMsg = (get().messagesByChat[chatId] ?? []).find(
      (m) => m.id === messageId
    );
    const deletedAt = new Date().toISOString();

    set((state) => ({
      messagesByChat: {
        ...state.messagesByChat,
        [chatId]: (state.messagesByChat[chatId] ?? []).map((m) =>
          m.id === messageId
            ? {
                ...m,
                text: "Message deleted",
                deletedAt,
                attachment: undefined,
                ciphertext: undefined,
                nonce: undefined,
                keyEnvelopes: undefined,
              }
            : m
        ),
      },
    }));
    saveSnapshotFromState(get());

    const enqueueDelete = () => {
      set((state) => {
        const nextQueue: OfflineQueueItem[] = [
          ...state.outboxQueue.filter(
            (q) => !(q.type === "delete_message" && q.messageId === messageId)
          ),
          {
            id: makeQueueId(),
            type: "delete_message",
            chatId,
            messageId,
            createdAt: deletedAt,
            attempts: 0,
          },
        ];
        offlineStorage.saveOutbox(nextQueue);
        return { outboxQueue: nextQueue };
      });
    };

    if (!networkMonitor.isOnline() || messageId.startsWith("c-") || messageId.startsWith("att-")) {
      enqueueDelete();
      return { ok: true };
    }

    try {
      const updated = await apiService.deleteMessageHttp(chatId, messageId);
      set((state) => ({
        messagesByChat: {
          ...state.messagesByChat,
          [chatId]: mergeMessageList(
            state.messagesByChat[chatId] ?? [],
            updated
          ),
        },
      }));
      saveSnapshotFromState(get());
      return { ok: true };
    } catch (err) {
      if (isTransientOfflineError(err)) {
        enqueueDelete();
        return { ok: true };
      }
      if (existingMsg) {
        set((state) => ({
          messagesByChat: {
            ...state.messagesByChat,
            [chatId]: mergeMessageList(
              state.messagesByChat[chatId] ?? [],
              existingMsg
            ),
          },
        }));
        saveSnapshotFromState(get());
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Could not delete message",
      };
    }
  },

  toggleReaction: async (chatId, messageId, emoji) => {
    const existingMsg = (get().messagesByChat[chatId] ?? []).find(
      (m) => m.id === messageId
    );
    if (!existingMsg || existingMsg.deletedAt) return;

    const currentReactions = existingMsg.reactions ?? [];
    const existingEmoji = currentReactions.find((r) => r.emoji === emoji);
    const removing = Boolean(existingEmoji?.reactedByMe);
    const action: "add" | "remove" = removing ? "remove" : "add";

    const nextReactions = removing
      ? currentReactions
          .map((r) =>
            r.emoji === emoji
              ? { ...r, count: r.count - 1, reactedByMe: false }
              : r
          )
          .filter((r) => r.count > 0)
      : existingEmoji
      ? currentReactions.map((r) =>
          r.emoji === emoji
            ? { ...r, count: r.count + 1, reactedByMe: true }
            : r
        )
      : [...currentReactions, { emoji, count: 1, reactedByMe: true }];

    set((state) => ({
      messagesByChat: {
        ...state.messagesByChat,
        [chatId]: (state.messagesByChat[chatId] ?? []).map((m) =>
          m.id === messageId ? { ...m, reactions: nextReactions } : m
        ),
      },
    }));
    saveSnapshotFromState(get());

    const enqueueReaction = () => {
      set((state) => {
        const nextQueue: OfflineQueueItem[] = [
          ...state.outboxQueue.filter(
            (q) =>
              !(
                q.type === "toggle_reaction" &&
                q.messageId === messageId &&
                q.emoji === emoji
              )
          ),
          {
            id: makeQueueId(),
            type: "toggle_reaction",
            chatId,
            messageId,
            emoji,
            action,
            createdAt: new Date().toISOString(),
            attempts: 0,
          },
        ];
        offlineStorage.saveOutbox(nextQueue);
        return { outboxQueue: nextQueue };
      });
    };

    if (!networkMonitor.isOnline()) {
      enqueueReaction();
      return;
    }

    try {
      const res = await apiService.toggleReactionHttp(
        chatId,
        messageId,
        emoji,
        action
      );
      set((state) => ({
        messagesByChat: {
          ...state.messagesByChat,
          [chatId]: (state.messagesByChat[chatId] ?? []).map((m) =>
            m.id === messageId ? { ...m, reactions: res.reactions } : m
          ),
        },
      }));
      saveSnapshotFromState(get());
    } catch (err) {
      if (isTransientOfflineError(err)) {
        enqueueReaction();
      }
    }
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
    set((state) => {
      const nextQueue = state.outboxQueue.filter(
        (q) => !(q.type === "send_message" && q.chatId === chatId)
      );
      offlineStorage.saveOutbox(nextQueue);
      return {
        outboxQueue: nextQueue,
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
      };
    });
    saveSnapshotFromState(get());

    const enqueueClear = () => {
      const nextQueue: OfflineQueueItem[] = [
        ...get().outboxQueue.filter(
          (q) => !(q.type === "clear_chat" && q.chatId === chatId)
        ),
        {
          id: makeQueueId(),
          type: "clear_chat",
          chatId,
          createdAt: new Date().toISOString(),
          attempts: 0,
        },
      ];
      offlineStorage.saveOutbox(nextQueue);
      set({ outboxQueue: nextQueue });
    };

    if (!networkMonitor.isOnline()) {
      enqueueClear();
      return;
    }
    try {
      await apiService.clearConversationMessages(chatId);
    } catch (err) {
      if (isTransientOfflineError(err)) {
        enqueueClear();
      }
    }
  },

  markChatRead: (chatId) => {
    const sendReceipt = get().settings.readReceipts;
    set((state) => ({
      conversations: state.conversations.map((conv) =>
        conv.id === chatId ? { ...conv, unread: false, unreadCount: 0 } : conv
      ),
    }));
    saveSnapshotFromState(get());

    const enqueueMarkRead = () => {
      const nextQueue: OfflineQueueItem[] = [
        ...get().outboxQueue.filter(
          (q) => !(q.type === "mark_read" && q.chatId === chatId)
        ),
        {
          id: makeQueueId(),
          type: "mark_read",
          chatId,
          sendReadReceipt: sendReceipt,
          createdAt: new Date().toISOString(),
          attempts: 0,
        },
      ];
      offlineStorage.saveOutbox(nextQueue);
      set({ outboxQueue: nextQueue });
    };

    if (!networkMonitor.isOnline()) {
      enqueueMarkRead();
      return;
    }
    const sentWs = socketService.sendMarkRead(chatId, sendReceipt);
    if (!sentWs) {
      void apiService
        .markConversationRead(chatId, sendReceipt)
        .catch((err) => {
          if (isTransientOfflineError(err)) {
            enqueueMarkRead();
          }
        });
    }
  },

  ensureConversationForContact: async (contact) => {
    const existing = get().conversations.find(
      (c) => !c.isGroup && (c.peerId === contact.id || c.id === contact.id)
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

  syncGroupSenderKeys: async (chatId) => {
    const st = get();
    const sessionId = decodeJwtSessionId(st.authToken);
    if (!st.isAuthenticated || !sessionId || !st.profile.id || !networkMonitor.isOnline()) {
      return;
    }
    try {
      const res = await apiService.fetchGroupSenderKeys(chatId, sessionId);
      if (res.distributions.length > 0) {
        const imported = await decryptAndImportSenderKeyDistributions(
          st.profile.id,
          sessionId,
          res.distributions
        );
        if (imported > 0) {
          const existing = get().messagesByChat[chatId] ?? [];
          const lockedMsgs = existing.filter((m) => m.e2eeLocked);
          if (lockedMsgs.length > 0) {
            const redecrypted = await Promise.all(
              existing.map((m) =>
                m.e2eeLocked ? decryptMessageForStore(st.profile.id, m) : Promise.resolve(m)
              )
            );
            set((prev) => ({
              messagesByChat: {
                ...prev.messagesByChat,
                [chatId]: redecrypted,
              },
            }));
            saveSnapshotFromState(get());
          }
        }
      }
      if (res.epoch) {
        set((prev) => ({
          conversations: prev.conversations.map((c) =>
            c.id === chatId ? { ...c, senderKeyEpoch: res.epoch } : c
          ),
        }));
      }
    } catch {
      // Ignore transient sender-key sync errors
    }
  },

  createGroup: async (params) => {
    if (!networkMonitor.isOnline()) {
      return { ok: false, error: "Connect to the internet to create a group" };
    }
    try {
      const conversation = await apiService.createGroupConversation(params);
      set((state) => ({
        conversations: [
          conversation,
          ...state.conversations.filter((c) => c.id !== conversation.id),
        ],
        messagesByChat: {
          ...state.messagesByChat,
          [conversation.id]: state.messagesByChat[conversation.id] ?? [],
        },
        activeChatId: conversation.id,
      }));
      saveSnapshotFromState(get());
      void get().loadConversationMessages(conversation.id);
      return { ok: true, conversationId: conversation.id };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to create group",
      };
    }
  },

  updateGroupInfo: async (chatId, patch) => {
    try {
      const conversation = await apiService.updateGroupMetadata(chatId, patch);
      set((state) => ({
        conversations: state.conversations.map((c) =>
          c.id === chatId ? { ...c, ...conversation } : c
        ),
      }));
      saveSnapshotFromState(get());
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to update group",
      };
    }
  },

  addGroupMembers: async (chatId, memberIds) => {
    try {
      const res = await apiService.addGroupMembers(chatId, memberIds);
      set((state) => ({
        conversations: state.conversations.map((c) =>
          c.id === chatId ? { ...c, ...res.conversation } : c
        ),
      }));
      saveSnapshotFromState(get());
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to add members",
      };
    }
  },

  updateGroupMemberRole: async (chatId, userId, role) => {
    try {
      const conversation = await apiService.updateGroupMemberRole(
        chatId,
        userId,
        role
      );
      set((state) => ({
        conversations: state.conversations.map((c) =>
          c.id === chatId ? { ...c, ...conversation } : c
        ),
      }));
      saveSnapshotFromState(get());
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to update role",
      };
    }
  },

  removeGroupMember: async (chatId, userId) => {
    try {
      await apiService.removeGroupMember(chatId, userId);
      set((state) => ({
        conversations: state.conversations.map((c) =>
          c.id === chatId && c.members
            ? {
                ...c,
                members: c.members.filter((m) => m.id !== userId),
                memberCount: Math.max(0, (c.memberCount ?? c.members.length) - 1),
              }
            : c
        ),
      }));
      saveSnapshotFromState(get());
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to remove member",
      };
    }
  },

  leaveGroup: async (chatId) => {
    try {
      await apiService.leaveGroupConversation(chatId);
      set((state) => {
        const remainingConvs = state.conversations.filter((c) => c.id !== chatId);
        return {
          conversations: remainingConvs,
          activeChatId:
            state.activeChatId === chatId ? null : state.activeChatId,
        };
      });
      saveSnapshotFromState(get());
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to leave group",
      };
    }
  },

  loadPendingConnections: async () => {
    if (!get().isAuthenticated || !networkMonitor.isOnline()) return;
    try {
      const pendingConnections = await apiService.fetchPendingConnections();
      set({ pendingConnections });
      saveSnapshotFromState(get());
    } catch {
      // Ignore transient errors
    }
  },

  sendConnectionRequest: async (targetUserId) => {
    const enqueueRequest = () => {
      const pendingId = `pending-req-${Date.now()}`;
      set((state) => {
        const contact = state.discoverContacts.find(
          (c) => c.id === targetUserId
        );
        const nextOutgoing = contact
          ? [
              ...state.pendingConnections.outgoing,
              {
                id: pendingId,
                requesterId: state.profile.id,
                recipientId: targetUserId,
                status: "pending",
                createdAt: new Date().toISOString(),
                peer: {
                  id: contact.id,
                  name: contact.name,
                  username: contact.username,
                  bio: contact.bio,
                  avatar: contact.avatar,
                  online: Boolean(contact.online),
                },
              },
            ]
          : state.pendingConnections.outgoing;
        return {
          discoverContacts: state.discoverContacts.map((c) =>
            c.id === targetUserId
              ? {
                  ...c,
                  connectionStatus: "outgoing_pending",
                  pendingRequestId: pendingId,
                }
              : c
          ),
          pendingConnections: {
            ...state.pendingConnections,
            outgoing: nextOutgoing,
          },
        };
      });
      const nextQueue: OfflineQueueItem[] = [
        ...get().outboxQueue,
        {
          id: makeQueueId(),
          type: "connection_request",
          targetUserId,
          createdAt: new Date().toISOString(),
          attempts: 0,
        },
      ];
      offlineStorage.saveOutbox(nextQueue);
      set({ outboxQueue: nextQueue });
      saveSnapshotFromState(get());
    };

    if (!networkMonitor.isOnline()) {
      enqueueRequest();
      return { ok: true };
    }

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
      saveSnapshotFromState(get());
      void get().loadPendingConnections();
      if (res.status === "connected") {
        void get().loadChatData();
      }
      return { ok: true };
    } catch (err) {
      if (isTransientOfflineError(err)) {
        enqueueRequest();
        return { ok: true };
      }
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
    const enqueueByUsername = () => {
      const nextQueue: OfflineQueueItem[] = [
        ...get().outboxQueue,
        {
          id: makeQueueId(),
          type: "connection_request",
          username,
          createdAt: new Date().toISOString(),
          attempts: 0,
        },
      ];
      offlineStorage.saveOutbox(nextQueue);
      set({ outboxQueue: nextQueue });
    };

    if (!networkMonitor.isOnline()) {
      enqueueByUsername();
      return { ok: true, status: "queued" };
    }
    try {
      const res = await apiService.sendConnectionRequest({ username });
      void get().loadChatData();
      return { ok: true, status: res.status };
    } catch (err) {
      if (isTransientOfflineError(err)) {
        enqueueByUsername();
        return { ok: true, status: "queued" };
      }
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
    const enqueueCancel = () => {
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
          c.pendingRequestId === requestId
            ? {
                ...c,
                added: false,
                connectionStatus: "none",
                pendingRequestId: undefined,
              }
            : c
        ),
      }));
      if (!requestId.startsWith("pending-req-")) {
        const nextQueue: OfflineQueueItem[] = [
          ...get().outboxQueue,
          {
            id: makeQueueId(),
            type: "connection_cancel",
            requestId,
            createdAt: new Date().toISOString(),
            attempts: 0,
          },
        ];
        offlineStorage.saveOutbox(nextQueue);
        set({ outboxQueue: nextQueue });
      }
      saveSnapshotFromState(get());
    };

    if (!networkMonitor.isOnline() || requestId.startsWith("pending-req-")) {
      enqueueCancel();
      return { ok: true };
    }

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
      saveSnapshotFromState(get());
      return { ok: true };
    } catch (err) {
      if (isTransientOfflineError(err)) {
        enqueueCancel();
        return { ok: true };
      }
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
    const enqueueRespond = () => {
      const incomingReq = get().pendingConnections.incoming.find(
        (r) => r.id === requestId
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
          c.id === incomingReq?.requesterId || c.pendingRequestId === requestId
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
      const nextQueue: OfflineQueueItem[] = [
        ...get().outboxQueue,
        {
          id: makeQueueId(),
          type: "connection_respond",
          requestId,
          action,
          createdAt: new Date().toISOString(),
          attempts: 0,
        },
      ];
      offlineStorage.saveOutbox(nextQueue);
      set({ outboxQueue: nextQueue });
      saveSnapshotFromState(get());
    };

    if (!networkMonitor.isOnline()) {
      enqueueRespond();
      return { ok: true };
    }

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
      saveSnapshotFromState(get());
      if (action === "accept") {
        void get().loadChatData();
      }
      return { ok: true, conversationId: res.conversation?.id };
    } catch (err) {
      if (isTransientOfflineError(err)) {
        enqueueRespond();
        return { ok: true };
      }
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
      const reg = await registerBackgroundPushAsync();
      const perm = reg.ok ? "granted" : await requestNotificationPermission();
      const enabled = reg.ok || perm === "granted";
      cookies.set(COOKIE_KEYS.browserNotifications, String(enabled));
      set({ browserNotificationsEnabled: enabled });
      return;
    }
    await unregisterBackgroundPushAsync();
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
    saveSnapshotFromState(get());
    if (get().isAuthenticated) {
      const enqueue = () => {
        const nextQueue: OfflineQueueItem[] = [
          ...get().outboxQueue,
          {
            id: makeQueueId(),
            type: "update_settings",
            patch: { readReceipts: nextVal },
            createdAt: new Date().toISOString(),
            attempts: 0,
          },
        ];
        offlineStorage.saveOutbox(nextQueue);
        set({ outboxQueue: nextQueue });
      };
      if (!networkMonitor.isOnline()) {
        enqueue();
      } else {
        void apiService.updateMe({ readReceipts: nextVal }).catch((err) => {
          if (isTransientOfflineError(err)) enqueue();
        });
      }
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
    saveSnapshotFromState(get());
    if (get().isAuthenticated) {
      const enqueue = () => {
        const nextQueue: OfflineQueueItem[] = [
          ...get().outboxQueue,
          {
            id: makeQueueId(),
            type: "update_settings",
            patch: { messagePreviews: nextVal },
            createdAt: new Date().toISOString(),
            attempts: 0,
          },
        ];
        offlineStorage.saveOutbox(nextQueue);
        set({ outboxQueue: nextQueue });
      };
      if (!networkMonitor.isOnline()) {
        enqueue();
      } else {
        void apiService.updateMe({ messagePreviews: nextVal }).catch((err) => {
          if (isTransientOfflineError(err)) enqueue();
        });
      }
    }
  },
  toggleLinkPreviews: () => {
    const nextVal = !get().settings.linkPreviews;
    cookies.set(COOKIE_KEYS.linkPreviews, String(nextVal));
    set((state) => ({
      settings: {
        ...state.settings,
        linkPreviews: nextVal,
      },
    }));
    saveSnapshotFromState(get());
  },
  setAppearance: (appearance) => {
    cookies.set(COOKIE_KEYS.appearance, appearance);
    set((state) => ({
      settings: { ...state.settings, appearance },
    }));
    saveSnapshotFromState(get());
    if (get().isAuthenticated) {
      const enqueue = () => {
        const nextQueue: OfflineQueueItem[] = [
          ...get().outboxQueue,
          {
            id: makeQueueId(),
            type: "update_settings",
            patch: { appearance },
            createdAt: new Date().toISOString(),
            attempts: 0,
          },
        ];
        offlineStorage.saveOutbox(nextQueue);
        set({ outboxQueue: nextQueue });
      };
      if (!networkMonitor.isOnline()) {
        enqueue();
      } else {
        void apiService.updateMe({ appearance }).catch((err) => {
          if (isTransientOfflineError(err)) enqueue();
        });
      }
    }
  },

  cookieConsent: null,
  hydrateFromCookies: () => {
    const consent = cookies.get(COOKIE_KEYS.consent);
    const appearance = cookies.get(COOKIE_KEYS.appearance);
    const readReceipts = cookies.get(COOKIE_KEYS.readReceipts);
    const messagePreviews = cookies.get(COOKIE_KEYS.messagePreviews);
    const linkPreviews = cookies.get(COOKIE_KEYS.linkPreviews);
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
        linkPreviews:
          linkPreviews === "true" || linkPreviews === "false"
            ? linkPreviews === "true"
            : state.settings.linkPreviews,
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
    offlineStorage.clearAll();
    set({
      cookieConsent: null,
      isAuthenticated: false,
      authHydrated: true,
      authToken: null,
      registrationToken: null,
      wsConnected: false,
      isSyncingOutbox: false,
      lastSyncedAt: null,
      outboxQueue: [],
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

function clearUnauthorizedClientSession() {
  const current = useAppStore.getState();
  if (!current.isAuthenticated && !current.authToken) return;
  socketService.disconnect();
  cookies.remove(COOKIE_KEYS.authToken);
  offlineStorage.clearAll();
  void clearOfflineShellCache();
  useAppStore.setState({
    isAuthenticated: false,
    authHydrated: true,
    authToken: null,
    registrationToken: null,
    wsConnected: false,
    isSyncingOutbox: false,
    lastSyncedAt: null,
    outboxQueue: [],
    activeChatId: null,
    conversations: [],
    messagesByChat: {},
    discoverContacts: [],
    pendingConnections: { incoming: [], outgoing: [] },
    sessions: [],
    blockedUsers: [],
    fileTransfersByChat: {},
    peerSafetyByUser: {},
  });
}

setUnauthorizedHandler(() => {
  clearUnauthorizedClientSession();
});

networkMonitor.subscribe((online) => {
  const state = useAppStore.getState();
  useAppStore.setState({ isOnline: online });
  if (online && state.isAuthenticated) {
    socketService.connect(state.authToken);
    void useAppStore.getState().flushOutboxQueue();
    void useAppStore.getState().loadChatData();
    if (state.activeChatId) {
      void useAppStore.getState().loadConversationMessages(state.activeChatId);
    }
  }
});

// Subscribe store once to live WebSocket events
socketService.onEvent((event: SocketEvent) => {
  const state = useAppStore.getState();

  if (event.type === "authError") {
    clearUnauthorizedClientSession();
    return;
  }

  if (event.type === "connectionChange") {
    useAppStore.setState({ wsConnected: event.connected });
    if (event.connected) {
      networkMonitor.setOnline(true);
      void useAppStore.getState().flushOutboxQueue();
    }
    return;
  }

  if (event.type === "authenticated") {
    networkMonitor.setOnline(true);
    const onlineSet = new Set(event.onlineUserIds);
    useAppStore.setState((prev) => ({
      isOnline: true,
      conversations: prev.conversations.map((conv) => {
        if (conv.isGroup && conv.members) {
          const nextMembers = conv.members.map((m) => ({
            ...m,
            online: m.id === prev.profile.id || onlineSet.has(m.id),
          }));
          const onlineCount = nextMembers.filter((m) => m.online).length;
          return {
            ...conv,
            members: nextMembers,
            onlineCount,
            online: onlineCount > 1,
          };
        }
        return {
          ...conv,
          online: conv.peerId ? onlineSet.has(conv.peerId) : conv.online,
          lastSeen:
            conv.peerId && onlineSet.has(conv.peerId) ? undefined : conv.lastSeen,
        };
      }),
      discoverContacts: prev.discoverContacts.map((c) => ({
        ...c,
        online: onlineSet.has(c.id),
      })),
    }));
    void useAppStore.getState().flushOutboxQueue();
    return;
  }

  if (event.type === "presence") {
    useAppStore.setState((prev) => ({
      conversations: prev.conversations.map((conv) => {
        if (conv.isGroup && conv.members?.some((m) => m.id === event.userId)) {
          const nextMembers = conv.members.map((m) =>
            m.id === event.userId ? { ...m, online: event.online } : m
          );
          const onlineCount = nextMembers.filter((m) => m.online).length;
          return {
            ...conv,
            members: nextMembers,
            onlineCount,
            online: onlineCount > 1,
          };
        }
        if (conv.peerId === event.userId) {
          return {
            ...conv,
            online: event.online,
            lastSeen: event.online
              ? undefined
              : event.lastSeen || conv.lastSeen,
            isTyping: event.online ? conv.isTyping : false,
          };
        }
        return conv;
      }),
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
    const { conversationId, message: rawMessage } = event;
    clearPendingMessageTimer(rawMessage.clientMsgId);
    const isViewingThisChat = state.activeChatId === conversationId;
    const hasConversation = state.conversations.some(
      (c) => c.id === conversationId
    );

    const processIncomingMessage = async () => {
      if (
        rawMessage.senderKeyId !== undefined &&
        !rawMessage.isOwn &&
        rawMessage.messageType !== "system"
      ) {
        await useAppStore.getState().syncGroupSenderKeys(conversationId);
      }
      const message = await decryptMessageForStore(
        state.profile.id,
        rawMessage
      );
      const latestState = useAppStore.getState();
      const previewText =
        message.text ||
        (message.attachment
          ? formatAttachmentPreview(message.attachment)
          : "Encrypted message");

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
                lastMessage: previewText,
                timestamp: message.timestamp,
                unread: nextUnread,
                unreadCount: nextUnreadCount,
                isTyping: message.isOwn ? targetConv.isTyping : false,
              },
              ...prev.conversations.filter((c) => c.id !== conversationId),
            ]
          : prev.conversations;

        const nextQueue = message.clientMsgId
          ? prev.outboxQueue.filter(
              (q) =>
                !(
                  (q.type === "send_message" || q.type === "send_attachment") &&
                  q.clientMsgId === message.clientMsgId
                )
            )
          : prev.outboxQueue;
        if (nextQueue !== prev.outboxQueue) {
          offlineStorage.saveOutbox(nextQueue);
        }

        return {
          outboxQueue: nextQueue,
          messagesByChat: {
            ...prev.messagesByChat,
            [conversationId]: nextMsgs,
          },
          conversations: updatedConvs,
        };
      });
      saveSnapshotFromState(useAppStore.getState());

      if (!hasConversation) {
        void useAppStore.getState().loadChatData();
      }
      if (!message.isOwn && isViewingThisChat && !isDocumentHidden()) {
        useAppStore.getState().markChatRead(conversationId);
      }
      if (
        !message.isOwn &&
        latestState.browserNotificationsEnabled &&
        (!isViewingThisChat || (isDocumentHidden() && !hasActiveBackgroundPush()))
      ) {
        const conv = useAppStore
          .getState()
          .conversations.find((c) => c.id === conversationId);
        const senderTitle = conv?.name || "New message";
        const senderLabel =
          conv?.isGroup && message.senderName
            ? `${message.senderName}: `
            : conv?.username
            ? `${conv.username}: `
            : "";
        const body = latestState.settings.messagePreviews
          ? `${senderLabel}${previewText}`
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
    };
    void processIncomingMessage();
    return;
  }

  if (event.type === "message:edit" || event.type === "message:delete") {
    const { conversationId, message: rawMessage } = event;
    void decryptMessageForStore(state.profile.id, rawMessage).then((message) => {
      useAppStore.setState((prev) => ({
        messagesByChat: {
          ...prev.messagesByChat,
          [conversationId]: mergeMessageList(
            prev.messagesByChat[conversationId] ?? [],
            message
          ),
        },
      }));
      saveSnapshotFromState(useAppStore.getState());
    });
    return;
  }

  if (event.type === "message:reaction") {
    const { conversationId, messageId, reactions } = event;
    useAppStore.setState((prev) => ({
      messagesByChat: {
        ...prev.messagesByChat,
        [conversationId]: (prev.messagesByChat[conversationId] ?? []).map((m) =>
          m.id === messageId ? { ...m, reactions } : m
        ),
      },
    }));
    saveSnapshotFromState(useAppStore.getState());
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
    saveSnapshotFromState(useAppStore.getState());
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
    saveSnapshotFromState(useAppStore.getState());
    return;
  }

  if (event.type === "error" && event.conversationId && event.clientMsgId) {
    clearPendingMessageTimer(event.clientMsgId);
    useAppStore.setState((prev) => {
      const msgs = prev.messagesByChat[event.conversationId!];
      if (!msgs) return {};
      const nextQueue = prev.outboxQueue.filter(
        (q) =>
          !(
            q.type === "send_message" &&
            q.clientMsgId === event.clientMsgId
          )
      );
      if (nextQueue !== prev.outboxQueue) {
        offlineStorage.saveOutbox(nextQueue);
      }
      return {
        outboxQueue: nextQueue,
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
    saveSnapshotFromState(useAppStore.getState());
    return;
  }

  if (event.type === "group:updated") {
    const incoming = event.conversation;
    useAppStore.setState((prev) => {
      const existing = prev.conversations.find((c) => c.id === incoming.id);
      const mergedConv: Conversation = existing
        ? {
            ...existing,
            ...incoming,
            lastMessage:
              incoming.latestEnvelope &&
              existing.lastMessage &&
              existing.lastMessage !== "Encrypted message"
                ? existing.lastMessage
                : incoming.lastMessage,
          }
        : incoming;
      return {
        conversations: existing
          ? prev.conversations.map((c) =>
              c.id === incoming.id ? mergedConv : c
            )
          : [mergedConv, ...prev.conversations],
      };
    });
    saveSnapshotFromState(useAppStore.getState());
    return;
  }

  if (event.type === "group:removed") {
    useAppStore.setState((prev) => ({
      conversations: prev.conversations.filter(
        (c) => c.id !== event.conversationId
      ),
      activeChatId:
        prev.activeChatId === event.conversationId ? null : prev.activeChatId,
    }));
    saveSnapshotFromState(useAppStore.getState());
    return;
  }

  if (event.type === "group:sender-key") {
    void useAppStore.getState().syncGroupSenderKeys(event.conversationId);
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

    if (
      acceptedForRing &&
      state.browserNotificationsEnabled &&
      isDocumentHidden() &&
      !hasActiveBackgroundPush()
    ) {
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
