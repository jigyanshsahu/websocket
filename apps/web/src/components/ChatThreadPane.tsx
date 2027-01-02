"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Ban,
  Check,
  ChevronRight,
  ExternalLink,
  FileUp,
  Info,
  KeyRound,
  LogOut,
  Mic,
  Paperclip,
  Phone,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import { apiService } from "../services/api";
import {
  extractFirstHttpUrl,
  formatLinkDomain,
} from "../services/links";
import {
  MAX_PERSISTENT_ATTACHMENT_BYTES,
  readFileAsBytes,
  triggerFileDownload,
} from "../services/media";
import {
  formatDurationMs,
  MAX_VOICE_DURATION_MS,
  VoiceRecorderSession,
} from "../services/voiceAudio";
import { useAppStore } from "../store/useAppStore";
import { FileTransferItem, LinkPreview, Message } from "../types";
import { FileTransferCard } from "./FileTransferCard";
import {
  InkAvatar,
  InkBadge,
  InkButton,
  InkModal,
} from "./InkPrimitives";
import { MessageBubble } from "./MessageBubble";
import { ProfileQrMatrix } from "./ProfileQrMatrix";

const EMPTY_MESSAGES: Message[] = [];
const EMPTY_FILE_TRANSFERS: FileTransferItem[] = [];
const KRYPTBOT_USER_ID = "00000000-0000-4000-8000-00000000b071";

function formatAtHandle(raw?: string): string {
  const clean = (raw || "").trim().replace(/^@+/, "");
  return clean ? `@${clean}` : "";
}

export function ChatThreadPane({
  chatId,
  onBackMobile,
  showMobileBack = false,
}: {
  chatId: string;
  onBackMobile?: () => void;
  showMobileBack?: boolean;
}) {
  const profile = useAppStore((s) => s.profile);
  const conversations = useAppStore((s) => s.conversations);
  const messages = useAppStore(
    (s) => s.messagesByChat[chatId] || EMPTY_MESSAGES
  );
  const hasMore = useAppStore((s) => Boolean(s.messageHasMoreByChat[chatId]));
  const loadingMore = useAppStore((s) => Boolean(s.loadingMoreByChat[chatId]));
  const fileTransfers = useAppStore(
    (s) => s.fileTransfersByChat[chatId] || EMPTY_FILE_TRANSFERS
  );
  const discoverContacts = useAppStore((s) => s.discoverContacts);
  const settings = useAppStore((s) => s.settings);
  const peerSafetyByUser = useAppStore((s) => s.peerSafetyByUser);
  const highlightedMessageId = useAppStore((s) => s.highlightedMessageId);

  const loadConversationMessages = useAppStore(
    (s) => s.loadConversationMessages
  );
  const loadEarlierMessages = useAppStore((s) => s.loadEarlierMessages);
  const markChatRead = useAppStore((s) => s.markChatRead);
  const sendMessage = useAppStore((s) => s.sendMessage);
  const sendAttachmentMessage = useAppStore((s) => s.sendAttachmentMessage);
  const editMessage = useAppStore((s) => s.editMessage);
  const deleteMessage = useAppStore((s) => s.deleteMessage);
  const toggleReaction = useAppStore((s) => s.toggleReaction);
  const retryMessage = useAppStore((s) => s.retryMessage);
  const setTyping = useAppStore((s) => s.setTyping);
  const clearChatMessages = useAppStore((s) => s.clearChatMessages);
  const startCall = useAppStore((s) => s.startCall);
  const startFileTransfer = useAppStore((s) => s.startFileTransfer);
  const refreshPeerSafetyNumber = useAppStore(
    (s) => s.refreshPeerSafetyNumber
  );
  const verifyPeerSafetyNumber = useAppStore((s) => s.verifyPeerSafetyNumber);
  const unverifyPeerSafetyNumber = useAppStore(
    (s) => s.unverifyPeerSafetyNumber
  );
  const syncGroupSenderKeys = useAppStore((s) => s.syncGroupSenderKeys);
  const updateGroupInfo = useAppStore((s) => s.updateGroupInfo);
  const addGroupMembers = useAppStore((s) => s.addGroupMembers);
  const updateGroupMemberRole = useAppStore((s) => s.updateGroupMemberRole);
  const removeGroupMember = useAppStore((s) => s.removeGroupMember);
  const leaveGroup = useAppStore((s) => s.leaveGroup);
  const blockUser = useAppStore((s) => s.blockUser);
  const unblockUser = useAppStore((s) => s.unblockUser);
  const blockedUsers = useAppStore((s) => s.blockedUsers);
  const setHighlightedMessageId = useAppStore((s) => s.setHighlightedMessageId);

  const conversation = useMemo(
    () => conversations.find((c) => c.id === chatId) || null,
    [conversations, chatId]
  );

  const isGroup = Boolean(conversation?.isGroup);
  const peerId = conversation?.peerId || "";
  const isBot = !isGroup && peerId === KRYPTBOT_USER_ID;
  const isPeerBlocked = Boolean(
    !isGroup && peerId && blockedUsers.some((u) => u.id === peerId)
  );
  const safetyStatus = peerId ? peerSafetyByUser[peerId] : undefined;

  const [draft, setDraft] = useState("");
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [linkDraftPreview, setLinkDraftPreview] = useState<LinkPreview | null>(
    null
  );
  const [dismissedLinkUrl, setDismissedLinkUrl] = useState<string | null>(null);
  const [composerErr, setComposerErr] = useState("");
  const [sendingAtt, setSendingAtt] = useState(false);

  // Recording state
  const [recording, setRecording] = useState(false);
  const [recElapsedMs, setRecElapsedMs] = useState(0);
  const [recBars, setRecBars] = useState<number[]>([]);
  const recorderRef = useRef<VoiceRecorderSession | null>(null);

  // Thread search
  const [searchOpen, setSearchOpen] = useState(false);
  const [threadQuery, setThreadQuery] = useState("");
  const [matchCursor, setMatchCursor] = useState(0);

  // Drawers & Modals
  const [infoOpen, setInfoOpen] = useState(false);
  const [safetyModalOpen, setSafetyModalOpen] = useState(false);
  const [lightboxImg, setLightboxImg] = useState<{
    url: string;
    name: string;
  } | null>(null);
  const [externalConfirmUrl, setExternalConfirmUrl] = useState<string | null>(
    null
  );
  const [editGroupTitle, setEditGroupTitle] = useState("");
  const [editGroupDesc, setEditGroupDesc] = useState("");
  const [addingMemberId, setAddingMemberId] = useState("");

  const scrollViewportRef = useRef<HTMLDivElement | null>(null);
  const fileUploadRef = useRef<HTMLInputElement | null>(null);
  const p2pFileInputRef = useRef<HTMLInputElement | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load thread + mark read + safety number check
  useEffect(() => {
    void loadConversationMessages(chatId);
    markChatRead(chatId);
  }, [chatId, loadConversationMessages, markChatRead]);

  useEffect(() => {
    if (!isGroup && peerId) {
      void refreshPeerSafetyNumber(peerId);
    }
  }, [isGroup, peerId, refreshPeerSafetyNumber]);

  useEffect(() => {
    if (conversation && isGroup) {
      setEditGroupTitle(conversation.name || "");
      setEditGroupDesc(conversation.description || "");
    }
  }, [conversation, isGroup]);

  // Auto scroll when message arrives
  useEffect(() => {
    if (highlightedMessageId) {
      const el = document.getElementById(`msg-${highlightedMessageId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
    }
    const vp = scrollViewportRef.current;
    if (!vp) return;
    const distanceFromBottom =
      vp.scrollHeight - vp.scrollTop - vp.clientHeight;
    if (distanceFromBottom < 260) {
      vp.scrollTop = vp.scrollHeight;
    }
  }, [messages.length, highlightedMessageId]);

  // Debounced link preview fetcher
  useEffect(() => {
    if (!settings.linkPreviews || editingMsg) {
      setLinkDraftPreview(null);
      return;
    }
    const detected = extractFirstHttpUrl(draft);
    if (!detected || detected === dismissedLinkUrl) {
      setLinkDraftPreview(null);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      void apiService
        .fetchLinkPreview(detected)
        .then((res) => {
          if (active) setLinkDraftPreview(res.preview);
        })
        .catch(() => {
          if (active) setLinkDraftPreview(null);
        });
    }, 450);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [draft, settings.linkPreviews, dismissedLinkUrl, editingMsg]);

  const threadMatches = useMemo(() => {
    const q = threadQuery.trim().toLowerCase();
    if (!q) return [];
    return messages
      .filter((m) => !m.deletedAt && m.text.toLowerCase().includes(q))
      .map((m) => m.id);
  }, [messages, threadQuery]);

  const jumpToMatch = (idx: number) => {
    if (threadMatches.length === 0) return;
    const wrapped =
      ((idx % threadMatches.length) + threadMatches.length) %
      threadMatches.length;
    setMatchCursor(wrapped);
    const id = threadMatches[wrapped];
    setHighlightedMessageId(id);
    document
      .getElementById(`msg-${id}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const jumpToMessageId = (id: string) => {
    setHighlightedMessageId(id);
    document
      .getElementById(`msg-${id}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => setHighlightedMessageId(null), 2200);
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    setTyping(chatId, Boolean(value.trim()));
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    if (value.trim()) {
      typingTimerRef.current = setTimeout(() => setTyping(chatId, false), 2200);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    setComposerErr("");
    setTyping(chatId, false);

    if (editingMsg) {
      const target = editingMsg;
      setEditingMsg(null);
      setDraft("");
      const res = await editMessage(chatId, target.id, clean);
      if (!res.ok && res.error) setComposerErr(res.error);
      return;
    }

    const previewToSend = linkDraftPreview || undefined;
    const replyId = replyingTo?.id;
    setDraft("");
    setReplyingTo(null);
    setLinkDraftPreview(null);
    setDismissedLinkUrl(null);
    sendMessage(chatId, clean, undefined, {
      replyToId: replyId,
      linkPreview: previewToSend,
    });
    requestAnimationFrame(() => {
      if (scrollViewportRef.current) {
        scrollViewportRef.current.scrollTop =
          scrollViewportRef.current.scrollHeight;
      }
    });
  };

  const handlePickAttachment = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setComposerErr("");

    if (file.size > MAX_PERSISTENT_ATTACHMENT_BYTES) {
      setComposerErr(
        "File exceeds 25 MB cloud E2EE limit. Use 'Send Large File P2P' in chat info."
      );
      return;
    }

    setSendingAtt(true);
    try {
      const rawBytes = await readFileAsBytes(file);
      const localUri = URL.createObjectURL(file);
      const res = await sendAttachmentMessage(chatId, {
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        rawBytes,
        caption: draft.trim(),
        replyToId: replyingTo?.id,
        localUri,
      });
      if (!res.ok && res.error) {
        setComposerErr(res.error);
      } else {
        setDraft("");
        setReplyingTo(null);
      }
    } catch (err) {
      setComposerErr(
        err instanceof Error ? err.message : "Failed to encrypt attachment"
      );
    } finally {
      setSendingAtt(false);
    }
  };

  const handlePickP2pFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !peerId) return;
    const res = await startFileTransfer(chatId, peerId, file);
    if (!res.ok && res.error) {
      setComposerErr(res.error);
    }
  };

  const startVoiceRecord = async () => {
    setComposerErr("");
    try {
      const session = new VoiceRecorderSession();
      recorderRef.current = session;
      setRecElapsedMs(0);
      setRecBars([]);
      setRecording(true);
      await session.start(
        (info) => {
          setRecElapsedMs(info.elapsedMs);
          setRecBars(info.liveBars);
        },
        () => {
          void finishVoiceRecord();
        }
      );
    } catch (err) {
      setRecording(false);
      setComposerErr(
        err instanceof Error ? err.message : "Microphone unavailable"
      );
    }
  };

  const cancelVoiceRecord = async () => {
    await recorderRef.current?.cancel();
    recorderRef.current = null;
    setRecording(false);
    setRecElapsedMs(0);
    setRecBars([]);
  };

  const finishVoiceRecord = async () => {
    const session = recorderRef.current;
    recorderRef.current = null;
    setRecording(false);
    if (!session) return;
    setSendingAtt(true);
    try {
      const clip = await session.stop();
      if (!clip) {
        setSendingAtt(false);
        return;
      }
      const res = await sendAttachmentMessage(chatId, {
        name: clip.fileName,
        mimeType: clip.mimeType,
        rawBytes: clip.bytes,
        durationMs: clip.durationMs,
        waveform: clip.waveform,
        localUri: clip.localUri,
        replyToId: replyingTo?.id,
      });
      if (!res.ok && res.error) {
        setComposerErr(res.error);
      } else {
        setReplyingTo(null);
      }
    } catch (err) {
      setComposerErr(
        err instanceof Error ? err.message : "Voice note failed to send"
      );
    } finally {
      setSendingAtt(false);
    }
  };

  const isAdmin = Boolean(
    conversation &&
      (conversation.myRole === "admin" ||
        conversation.members?.find((m) => m.id === profile.id)?.role ===
          "admin")
  );

  const nonMemberFriends = useMemo(() => {
    if (!conversation) return [];
    const existing = new Set((conversation.members || []).map((m) => m.id));
    return discoverContacts.filter(
      (c) => (c.connectionStatus || "none") === "connected" && !existing.has(c.id)
    );
  }, [conversation, discoverContacts]);

  if (!conversation) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center opacity-75">
        <p className="font-display text-lg font-extrabold">
          Select a conversation
        </p>
        <p className="text-xs mt-1 max-w-xs">
          Pick a thread from the left or start a new encrypted chat or group.
        </p>
      </div>
    );
  }

  return (
    <div className="h-full flex min-h-0 overflow-hidden">
      {/* Main Chat Column */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden bg-[var(--ink-surface-low)]/60">
        {/* Stitch Floating Comic Header Card */}
        <header className="shrink-0 mx-3 sm:mx-6 mt-3 sm:mt-5 mb-2 bg-[var(--ink-surface-lowest)] rounded-2xl px-4 sm:px-5 py-3 flex items-center justify-between gap-2 stitch-comic-md">
          <div className="flex items-center gap-2.5 min-w-0">
            {showMobileBack && onBackMobile ? (
              <button
                type="button"
                onClick={onBackMobile}
                aria-label="Back to chats"
                className="h-9 w-9 rounded-xl ink-border flex items-center justify-center shrink-0 cursor-pointer"
                style={{ background: "var(--ink-surface-low)" }}
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            ) : null}

            <InkAvatar
              name={conversation.name}
              avatar={conversation.avatar}
              online={!isGroup && conversation.online}
              isGroup={isGroup}
              size="md"
            />

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-display font-extrabold text-base truncate">
                  {conversation.name}
                </h2>
                {isGroup ? (
                  <InkBadge tone="secondary">Group</InkBadge>
                ) : isBot ? (
                  <InkBadge tone="primary">Groq AI</InkBadge>
                ) : null}
              </div>
              <p className="text-[11px] font-semibold opacity-70 truncate">
                {conversation.isTyping
                  ? "typing..."
                  : isGroup
                  ? `${conversation.memberCount || conversation.members?.length || 1} members • Sender Keys v1`
                  : conversation.online
                  ? `${formatAtHandle(conversation.username)} • Online`
                  : formatAtHandle(conversation.username)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isGroup && !isBot && peerId ? (
              <button
                type="button"
                onClick={() => setSafetyModalOpen(true)}
                title="Safety Numbers Verification"
                className="h-9 px-2.5 rounded-xl ink-border flex items-center gap-1 text-xs font-bold cursor-pointer"
                style={{
                  background: safetyStatus?.keyChanged
                    ? "var(--ink-error-container)"
                    : safetyStatus?.verified
                    ? "var(--ink-success-bg)"
                    : "var(--ink-surface-low)",
                  color: safetyStatus?.keyChanged
                    ? "var(--ink-on-error-container)"
                    : safetyStatus?.verified
                    ? "var(--ink-success-ink)"
                    : "var(--ink-on-surface)",
                }}
              >
                {safetyStatus?.keyChanged ? (
                  <ShieldAlert className="h-4 w-4" />
                ) : safetyStatus?.verified ? (
                  <ShieldCheck className="h-4 w-4" />
                ) : (
                  <ShieldQuestion className="h-4 w-4" />
                )}
                <span className="hidden md:inline">
                  {safetyStatus?.keyChanged
                    ? "Key Changed"
                    : safetyStatus?.verified
                    ? "Verified"
                    : "E2EE"}
                </span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              title="Search in chat"
              className="h-10 w-10 rounded-full text-[var(--ink-on-surface-variant)] hover:bg-[var(--ink-surface-container)] hover:text-[var(--ink-secondary)] flex items-center justify-center transition-colors cursor-pointer"
            >
              <Search className="h-5 w-5" />
            </button>

            {!isGroup && !isBot && !isPeerBlocked ? (
              <>
                <button
                  type="button"
                  onClick={() => void startCall(chatId, "audio")}
                  title="Audio Call"
                  className="h-10 w-10 rounded-full text-[var(--ink-on-surface-variant)] hover:bg-[var(--ink-surface-container)] hover:text-[var(--ink-secondary)] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Phone className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => void startCall(chatId, "video")}
                  title="Video Call"
                  className="h-10 w-10 rounded-full text-[var(--ink-on-surface-variant)] hover:bg-[var(--ink-surface-container)] hover:text-[var(--ink-secondary)] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Video className="h-5 w-5" />
                </button>
              </>
            ) : null}

            <button
              type="button"
              onClick={() => setInfoOpen((v) => !v)}
              title="Conversation Info"
              className={`h-10 w-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                infoOpen
                  ? "bg-[var(--ink-secondary-container)] text-white"
                  : "text-[var(--ink-on-surface-variant)] hover:bg-[var(--ink-surface-container)] hover:text-[var(--ink-secondary)]"
              }`}
            >
              {isGroup ? (
                <Users className="h-5 w-5" />
              ) : (
                <Info className="h-5 w-5" />
              )}
            </button>
          </div>
        </header>

        {/* Key Change Warning */}
        {!isGroup && safetyStatus?.keyChanged ? (
          <div
            className="px-4 py-2 text-xs font-bold flex items-center justify-between gap-2 border-b border-[var(--ink-border)]"
            style={{
              background: "var(--ink-error-container)",
              color: "var(--ink-on-error-container)",
            }}
          >
            <span>
              {conversation.name}&apos;s encryption key changed (new device or
              re-install). Re-verify safety number.
            </span>
            <button
              type="button"
              onClick={() => setSafetyModalOpen(true)}
              className="underline shrink-0 cursor-pointer"
            >
              Verify
            </button>
          </div>
        ) : null}

        {/* In-Thread Search Bar */}
        {searchOpen ? (
          <div
            className="px-4 py-2 border-b border-[var(--ink-outline-variant)] flex items-center gap-2"
            style={{ background: "var(--ink-surface-low)" }}
          >
            <Search className="h-4 w-4 opacity-60 shrink-0" />
            <input
              type="text"
              value={threadQuery}
              onChange={(e) => {
                setThreadQuery(e.target.value);
                setMatchCursor(0);
              }}
              placeholder="Find in conversation..."
              autoFocus
              className="flex-1 bg-transparent text-sm outline-none"
            />
            {threadMatches.length > 0 ? (
              <div className="flex items-center gap-1 text-xs font-bold">
                <span>
                  {matchCursor + 1} / {threadMatches.length}
                </span>
                <button
                  type="button"
                  onClick={() => jumpToMatch(matchCursor - 1)}
                  className="p-1 rounded hover:bg-black/10 cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => jumpToMatch(matchCursor + 1)}
                  className="p-1 rounded hover:bg-black/10 cursor-pointer"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : threadQuery.trim() ? (
              <span className="text-xs opacity-65">0 matches</span>
            ) : null}
            <button
              type="button"
              onClick={() => {
                setSearchOpen(false);
                setThreadQuery("");
                setHighlightedMessageId(null);
              }}
              className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {/* Active WebRTC P2P Transfers */}
        {fileTransfers.length > 0 ? (
          <div className="px-4 py-2 flex flex-col gap-1.5 border-b border-[var(--ink-outline-variant)] bg-black/5">
            {fileTransfers.map((ft) => (
              <FileTransferCard key={ft.transferId} item={ft} />
            ))}
          </div>
        ) : null}

        {/* Messages Scroll Viewport */}
        <div
          ref={scrollViewportRef}
          className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 py-4"
        >
          <div className="max-w-4xl mx-auto w-full min-h-full flex flex-col gap-1">
          {hasMore ? (
            <div className="flex justify-center pb-3">
              <InkButton
                variant="outline"
                size="sm"
                loading={loadingMore}
                onClick={() => void loadEarlierMessages(chatId)}
              >
                Load earlier messages
              </InkButton>
            </div>
          ) : null}

          {messages.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center opacity-70 py-12">
              <p className="font-display font-bold text-sm">
                End-to-End Encrypted Thread
              </p>
              <p className="text-xs mt-1 max-w-xs">
                {isGroup
                  ? "Messages are encrypted locally using group Sender Keys."
                  : "Messages use X3DH + Double Ratchet encryption directly between devices."}
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <MessageBubble
                key={msg.clientMsgId || msg.id}
                message={msg}
                isGroup={isGroup}
                highlighted={highlightedMessageId === msg.id}
                showLinkPreviews={settings.linkPreviews}
                onReply={(m) => {
                  setEditingMsg(null);
                  setReplyingTo(m);
                }}
                onEdit={(m) => {
                  setReplyingTo(null);
                  setEditingMsg(m);
                  setDraft(m.text);
                }}
                onDelete={(m) => void deleteMessage(chatId, m.id)}
                onReact={(m, emoji) => void toggleReaction(chatId, m.id, emoji)}
                onRetry={(m) =>
                  retryMessage(chatId, m.clientMsgId || m.id)
                }
                onJumpToMessage={jumpToMessageId}
                onRequestOpenLink={(url) => setExternalConfirmUrl(url)}
                onPreviewImage={(url, name) => setLightboxImg({ url, name })}
              />
            ))
          )}
          </div>
        </div>

        {/* Composer Banners & Stitch Floating Pill Composer */}
        <div className="shrink-0 px-3 sm:px-6 pb-3 sm:pb-5 pt-1 flex flex-col gap-2">
          {isPeerBlocked ? (
            <div
              className="rounded-2xl ink-border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              style={{
                background: "var(--ink-error-container)",
                color: "var(--ink-on-error-container)",
              }}
            >
              <div className="flex items-center gap-2 font-bold">
                <Ban className="h-4 w-4 shrink-0" />
                <span>
                  You blocked {formatAtHandle(conversation.username)}. Unblock
                  to resume encrypted messaging and calls.
                </span>
              </div>
              <InkButton
                size="sm"
                variant="outline"
                onClick={() => void unblockUser(peerId)}
              >
                Unblock {formatAtHandle(conversation.username)}
              </InkButton>
            </div>
          ) : (
            <>
          {replyingTo ? (
            <div
              className="rounded-xl px-3 py-1.5 border-l-4 border-[var(--ink-secondary-container)] flex items-center justify-between gap-2 text-xs"
              style={{ background: "var(--ink-surface-low)" }}
            >
              <div className="min-w-0">
                <div className="font-extrabold">
                  Replying to {replyingTo.senderName || "message"}
                </div>
                <div className="truncate opacity-75">{replyingTo.text}</div>
              </div>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                className="p-1 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {editingMsg ? (
            <div
              className="rounded-xl px-3 py-1.5 border-l-4 border-[var(--ink-secondary)] flex items-center justify-between gap-2 text-xs"
              style={{ background: "var(--ink-surface-low)" }}
            >
              <div className="min-w-0">
                <div className="font-extrabold">Editing message</div>
                <div className="truncate opacity-75">{editingMsg.text}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingMsg(null);
                  setDraft("");
                }}
                className="p-1 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {linkDraftPreview ? (
            <div
              className="rounded-xl px-3 py-2 border border-[var(--ink-outline-variant)] flex items-center justify-between gap-2 text-xs"
              style={{ background: "var(--ink-surface-low)" }}
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--ink-secondary)]">
                  {linkDraftPreview.siteName ||
                    formatLinkDomain(linkDraftPreview.url)}
                </div>
                <div className="font-bold truncate">
                  {linkDraftPreview.title}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDismissedLinkUrl(linkDraftPreview.url);
                  setLinkDraftPreview(null);
                }}
                className="p-1 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {composerErr ? (
            <div className="text-xs font-bold text-[var(--ink-error)] flex items-center justify-between">
              <span>{composerErr}</span>
              <button
                type="button"
                onClick={() => setComposerErr("")}
                className="underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          ) : null}

          {/* Hidden File Inputs */}
          <input
            ref={fileUploadRef}
            type="file"
            className="hidden"
            onChange={handlePickAttachment}
          />
          <input
            ref={p2pFileInputRef}
            type="file"
            className="hidden"
            onChange={handlePickP2pFile}
          />

          {recording ? (
            <div className="flex items-center gap-3 py-1">
              <button
                type="button"
                onClick={() => void cancelVoiceRecord()}
                className="h-10 w-10 rounded-xl ink-border flex items-center justify-center text-[var(--ink-error)] cursor-pointer"
                style={{ background: "var(--ink-error-container)" }}
                title="Cancel recording"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <div className="flex-1 h-10 rounded-xl ink-border px-3 flex items-center gap-2 bg-[var(--ink-surface-low)]">
                <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse shrink-0" />
                <span className="text-xs font-mono font-bold shrink-0">
                  {formatDurationMs(recElapsedMs)} /{" "}
                  {formatDurationMs(MAX_VOICE_DURATION_MS)}
                </span>
                <div className="flex-1 flex items-center gap-[2px] h-5 overflow-hidden">
                  {recBars.map((b, i) => (
                    <span
                      key={i}
                      className="flex-1 rounded-full"
                      style={{
                        height: `${Math.round(Math.max(0.2, b) * 100)}%`,
                        background: "var(--ink-secondary)",
                      }}
                    />
                  ))}
                </div>
              </div>
              <InkButton
                variant="primary"
                size="sm"
                onClick={() => void finishVoiceRecord()}
              >
                <Send className="h-4 w-4" />
                Send Voice
              </InkButton>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="bg-[var(--ink-surface-lowest)] rounded-full px-3 py-2 flex items-center gap-2 stitch-comic-sm"
            >
              <button
                type="button"
                onClick={() => fileUploadRef.current?.click()}
                disabled={sendingAtt}
                title="Attach encrypted file or photo (up to 25 MB)"
                className="h-9 w-9 rounded-full text-[var(--ink-on-surface-variant)] hover:bg-[var(--ink-surface-container)] hover:text-[var(--ink-secondary)] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Paperclip className="h-5 w-5" />
              </button>

              {!isGroup && peerId ? (
                <button
                  type="button"
                  onClick={() => p2pFileInputRef.current?.click()}
                  title="Direct P2P WebRTC Large File Transfer"
                  className="hidden sm:flex h-9 w-9 rounded-full text-[var(--ink-on-surface-variant)] hover:bg-[var(--ink-surface-container)] hover:text-[var(--ink-secondary)] items-center justify-center shrink-0 cursor-pointer"
                >
                  <FileUp className="h-5 w-5" />
                </button>
              ) : null}

              <textarea
                rows={1}
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    typeof window !== "undefined" &&
                    window.innerWidth >= 900
                  ) {
                    e.preventDefault();
                    void handleSubmit();
                  }
                }}
                placeholder={`Write a message to ${conversation.name}...`}
                className="flex-1 min-h-9 max-h-28 resize-none bg-transparent border-0 px-2 py-1.5 text-sm text-[var(--ink-on-surface)] placeholder:text-[var(--ink-outline)] outline-none"
              />

              {draft.trim() ? (
                <button
                  type="submit"
                  disabled={sendingAtt}
                  aria-label="Send message"
                  className="h-10 px-5 rounded-full bg-[var(--ink-secondary-container)] hover:bg-[var(--ink-secondary)] text-white font-display font-bold text-sm flex items-center gap-1.5 stitch-comic-sm shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <span>Send</span>
                  <Send className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startVoiceRecord()}
                  disabled={sendingAtt}
                  title="Record Voice Note"
                  className="h-10 w-10 rounded-full bg-[var(--ink-secondary-container)] hover:opacity-90 flex items-center justify-center text-white stitch-comic-sm shrink-0 cursor-pointer"
                >
                  <Mic className="h-4 w-4" />
                </button>
              )}
            </form>
          )}
            </>
          )}
        </div>
      </div>

      {/* Right Info / Group Drawer */}
      {infoOpen ? (
        <aside
          className="fixed inset-0 z-30 xl:static xl:z-auto w-full xl:w-80 shrink-0 border-l-2 border-[var(--ink-border)] flex flex-col overflow-y-auto ink-glass"
        >
          <div className="px-4 py-3 border-b-2 border-[var(--ink-border)] flex items-center justify-between">
            <span className="font-display font-extrabold text-sm">
              {isGroup ? "Group Details" : "Contact & Security"}
            </span>
            <button
              type="button"
              onClick={() => setInfoOpen(false)}
              className="h-8 w-8 rounded-full ink-border flex items-center justify-center cursor-pointer"
              style={{ background: "var(--ink-surface-lowest)" }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-4 flex flex-col gap-4">
            <div className="flex flex-col items-center text-center gap-2">
              <InkAvatar
                name={conversation.name}
                avatar={conversation.avatar}
                online={!isGroup && conversation.online}
                isGroup={isGroup}
                size="xl"
              />
              <div className="font-display font-extrabold text-lg">
                {conversation.name}
              </div>
              {!isGroup ? (
                <div className="text-xs font-bold text-[var(--ink-secondary)]">
                  {formatAtHandle(conversation.username)}
                </div>
              ) : (
                <div className="text-xs opacity-75">
                  {conversation.description || "Encrypted Sender Key group"}
                </div>
              )}
            </div>

            {!isGroup ? (
              <div className="flex flex-col gap-2">
                <InkButton
                  variant="outline"
                  size="sm"
                  onClick={() => setSafetyModalOpen(true)}
                >
                  <ShieldCheck className="h-4 w-4" />
                  Verify Safety Number
                </InkButton>
                {peerId ? (
                  <InkButton
                    variant="outline"
                    size="sm"
                    onClick={() => p2pFileInputRef.current?.click()}
                  >
                    <FileUp className="h-4 w-4" />
                    Send Large File P2P
                  </InkButton>
                ) : null}
                <InkButton
                  variant="outline"
                  size="sm"
                  onClick={() => void clearChatMessages(chatId)}
                >
                  <Trash2 className="h-4 w-4" />
                  Clear Local & Server Chat
                </InkButton>
                {peerId ? (
                  isPeerBlocked ? (
                    <InkButton
                      variant="primary"
                      size="sm"
                      onClick={() => void unblockUser(peerId)}
                    >
                      <Ban className="h-4 w-4" />
                      Unblock {formatAtHandle(conversation.username)}
                    </InkButton>
                  ) : (
                    <InkButton
                      variant="danger"
                      size="sm"
                      onClick={() => void blockUser(peerId)}
                    >
                      <Ban className="h-4 w-4" />
                      Block {formatAtHandle(conversation.username)}
                    </InkButton>
                  )
                ) : null}
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {!isAdmin ? (
                  <div
                    className="rounded-2xl ink-border px-3 py-2 text-[11px] font-bold opacity-85"
                    style={{ background: "var(--ink-surface-lowest)" }}
                  >
                    Member access: only group admins can edit group details,
                    invite contacts, or manage roles.
                  </div>
                ) : null}
                {isAdmin ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void updateGroupInfo(chatId, {
                        title: editGroupTitle.trim(),
                        description: editGroupDesc.trim(),
                      });
                    }}
                    className="rounded-2xl ink-border p-3 flex flex-col gap-2"
                    style={{ background: "var(--ink-surface-lowest)" }}
                  >
                    <span className="text-xs font-extrabold">
                      Edit Group Info
                    </span>
                    <input
                      type="text"
                      value={editGroupTitle}
                      onChange={(e) => setEditGroupTitle(e.target.value)}
                      placeholder="Group title"
                      className="rounded-xl ink-border px-2.5 py-1.5 text-xs outline-none"
                    />
                    <input
                      type="text"
                      value={editGroupDesc}
                      onChange={(e) => setEditGroupDesc(e.target.value)}
                      placeholder="Description"
                      className="rounded-xl ink-border px-2.5 py-1.5 text-xs outline-none"
                    />
                    <InkButton type="submit" size="sm" variant="primary">
                      Save Info
                    </InkButton>
                  </form>
                ) : null}

                <div
                  className="rounded-2xl ink-border p-3 flex flex-col gap-2"
                  style={{ background: "var(--ink-surface-lowest)" }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold">
                      Members ({conversation.members?.length || 0})
                    </span>
                    <button
                      type="button"
                      onClick={() => void syncGroupSenderKeys(chatId)}
                      className="text-[11px] font-bold text-[var(--ink-secondary)] underline flex items-center gap-1 cursor-pointer"
                    >
                      <KeyRound className="h-3 w-3" />
                      Sync Keys
                    </button>
                  </div>

                  <div className="flex flex-col gap-2 max-h-60 overflow-y-auto">
                    {(conversation.members || []).map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <InkAvatar
                            name={m.name}
                            avatar={m.avatar}
                            online={m.online}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <div className="font-bold truncate flex items-center gap-1.5">
                              <span>{m.name}</span>
                              {m.role === "admin" ? (
                                <InkBadge tone="primary">Admin</InkBadge>
                              ) : null}
                            </div>
                            <div className="text-[10px] opacity-70 truncate">
                              {formatAtHandle(m.username)}
                            </div>
                          </div>
                        </div>

                        {isAdmin && m.id !== profile.id ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                void updateGroupMemberRole(
                                  chatId,
                                  m.id,
                                  m.role === "admin" ? "member" : "admin"
                                )
                              }
                              className="px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer"
                            >
                              {m.role === "admin" ? "Demote" : "Promote"}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void removeGroupMember(chatId, m.id)
                              }
                              className="px-1.5 py-0.5 rounded border border-red-400 text-[var(--ink-error)] text-[10px] font-bold cursor-pointer"
                            >
                              Kick
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>

                  {isAdmin && nonMemberFriends.length > 0 ? (
                    <div className="pt-2 border-t border-[var(--ink-outline-variant)] flex gap-1.5">
                      <select
                        value={addingMemberId}
                        onChange={(e) => setAddingMemberId(e.target.value)}
                        className="flex-1 rounded-xl ink-border px-2 py-1.5 text-xs bg-transparent"
                      >
                        <option value="">Add friend to group…</option>
                        {nonMemberFriends.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name} ({formatAtHandle(f.username)})
                          </option>
                        ))}
                      </select>
                      <InkButton
                        size="sm"
                        variant="secondary"
                        disabled={!addingMemberId}
                        onClick={() => {
                          if (!addingMemberId) return;
                          void addGroupMembers(chatId, [addingMemberId]);
                          setAddingMemberId("");
                        }}
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                      </InkButton>
                    </div>
                  ) : null}
                </div>

                <InkButton
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    void leaveGroup(chatId);
                    onBackMobile?.();
                  }}
                >
                  <LogOut className="h-4 w-4" />
                  Leave Group
                </InkButton>
              </div>
            )}
          </div>
        </aside>
      ) : null}

      {/* Safety Number Modal */}
      <InkModal
        open={safetyModalOpen}
        onClose={() => setSafetyModalOpen(false)}
        title={`Verify ${conversation.name}`}
        subtitle="Compare these 60 digits or scan the fingerprint QR with your contact."
      >
        {safetyStatus ? (
          <div className="flex flex-col items-center gap-4">
            <ProfileQrMatrix value={safetyStatus.qrPayload} size={170} />

            <div className="grid grid-cols-4 gap-2 w-full">
              {safetyStatus.blocks.map((block, i) => (
                <div
                  key={i}
                  className="rounded-xl ink-border py-2 text-center font-mono text-sm font-extrabold"
                  style={{ background: "var(--ink-surface-low)" }}
                >
                  {block}
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between w-full gap-2 pt-2">
              {safetyStatus.verified && !safetyStatus.keyChanged ? (
                <>
                  <InkBadge tone="success">
                    <Check className="h-3 w-3" />
                    Verified
                  </InkBadge>
                  <InkButton
                    size="sm"
                    variant="outline"
                    onClick={() => void unverifyPeerSafetyNumber(peerId)}
                  >
                    Clear Verification
                  </InkButton>
                </>
              ) : (
                <InkButton
                  size="md"
                  variant="primary"
                  className="w-full"
                  onClick={() => void verifyPeerSafetyNumber(peerId)}
                >
                  <ShieldCheck className="h-4 w-4" />
                  Mark as Verified
                </InkButton>
              )}
            </div>
          </div>
        ) : (
          <p className="text-xs opacity-75">Computing safety fingerprint…</p>
        )}
      </InkModal>

      {/* External Link Safety Confirmation Modal */}
      <InkModal
        open={Boolean(externalConfirmUrl)}
        onClose={() => setExternalConfirmUrl(null)}
        title="Open External Link?"
        subtitle="This link goes outside KRYPT."
        maxWidth="max-w-md"
      >
        {externalConfirmUrl ? (
          <div className="flex flex-col gap-3">
            <div
              className="rounded-xl ink-border p-3 text-xs font-mono break-all"
              style={{ background: "var(--ink-surface-low)" }}
            >
              {externalConfirmUrl}
            </div>
            <div className="flex justify-end gap-2">
              <InkButton
                size="sm"
                variant="outline"
                onClick={() => setExternalConfirmUrl(null)}
              >
                Cancel
              </InkButton>
              <InkButton
                size="sm"
                variant="primary"
                onClick={() => {
                  const target = externalConfirmUrl;
                  setExternalConfirmUrl(null);
                  window.open(target, "_blank", "noopener,noreferrer");
                }}
              >
                <ExternalLink className="h-4 w-4" />
                Open Website
              </InkButton>
            </div>
          </div>
        ) : null}
      </InkModal>

      {/* Image Lightbox Modal */}
      {lightboxImg ? (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxImg(null)}
        >
          <div className="flex items-center justify-between w-full max-w-4xl mb-3 text-white">
            <span className="text-sm font-bold truncate">
              {lightboxImg.name}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerFileDownload(lightboxImg.url, lightboxImg.name);
                }}
                className="px-3 py-1.5 rounded-xl bg-white/15 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
                Download
              </button>
              <button
                type="button"
                onClick={() => setLightboxImg(null)}
                className="p-2 rounded-full bg-white/15 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxImg.url}
            alt={lightboxImg.name}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82dvh] max-w-full rounded-2xl ink-border object-contain"
          />
        </div>
      ) : null}
    </div>
  );
}
