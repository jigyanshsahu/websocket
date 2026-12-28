import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { Avatar } from "../components/Avatar";
import { FileTransferCard } from "../components/FileTransferCard";
import { InkButton } from "../components/InkButton";
import { InkModal } from "../components/InkModal";
import { MessageBubble } from "../components/MessageBubble";
import { OfflineStatusBanner } from "../components/OfflineStatusBanner";
import { ProfileQrMatrix } from "../components/ProfileQrMatrix";
import { TypingIndicator } from "../components/TypingIndicator";
import { FontFamilies, InkGradients, inkShadow, Radii, webBlur, webGradient, webNoOutline } from "../constants/theme";
import { readFileAsBytes } from "../services/media";
import { webrtcTransferManager } from "../services/webrtcTransfer";
import { useAppStore, useThemeColors } from "../store/useAppStore";
import { CallMode, Conversation, Message } from "../types";

const QUICK_REACTIONS = [
  "🔥 Lit!",
  "✨ Love this",
  "💜 Agreed",
  "👋 Hey!",
];

const MESSAGE_REACTION_EMOJIS = ["❤️", "🔥", "😂", "👍", "😮", "🎉"];
const EDIT_WINDOW_MS = 15 * 60 * 1000;

export interface ChatThreadPaneProps {
  chatId: string;
  embedded?: boolean;
}

export function ChatThreadPane({ chatId, embedded = false }: ChatThreadPaneProps) {
  const router = useRouter();
  const colors = useThemeColors();
  const appearance = useAppStore((s) => s.settings.appearance);
  const grads = appearance === "dark" ? InkGradients.dark : InkGradients.light;

  const conversations = useAppStore((s) => s.conversations);
  const messagesByChat = useAppStore((s) => s.messagesByChat);
  const messageHasMoreByChat = useAppStore((s) => s.messageHasMoreByChat);
  const loadingMoreByChat = useAppStore((s) => s.loadingMoreByChat);
  const sendMessage = useAppStore((s) => s.sendMessage);
  const sendAttachmentMessage = useAppStore((s) => s.sendAttachmentMessage);
  const editMessage = useAppStore((s) => s.editMessage);
  const deleteMessage = useAppStore((s) => s.deleteMessage);
  const toggleReaction = useAppStore((s) => s.toggleReaction);
  const retryMessage = useAppStore((s) => s.retryMessage);
  const hasKeyBackup = useAppStore((s) => s.hasKeyBackup);
  const needsKeyRestore = useAppStore((s) => s.needsKeyRestore);
  const keyBackupPromptDismissed = useAppStore(
    (s) => s.keyBackupPromptDismissed
  );
  const dismissKeyBackupPrompt = useAppStore((s) => s.dismissKeyBackupPrompt);
  const setupKeyBackupPin = useAppStore((s) => s.setupKeyBackupPin);
  const restoreKeyBackupPin = useAppStore((s) => s.restoreKeyBackupPin);
  const setTyping = useAppStore((s) => s.setTyping);
  const clearChatMessages = useAppStore((s) => s.clearChatMessages);
  const loadConversationMessages = useAppStore(
    (s) => s.loadConversationMessages
  );
  const loadEarlierMessages = useAppStore((s) => s.loadEarlierMessages);
  const loadChatData = useAppStore((s) => s.loadChatData);
  const markChatRead = useAppStore((s) => s.markChatRead);
  const setActiveChatId = useAppStore((s) => s.setActiveChatId);
  const blockUser = useAppStore((s) => s.blockUser);
  const unblockUser = useAppStore((s) => s.unblockUser);
  const fileTransfersByChat = useAppStore((s) => s.fileTransfersByChat);
  const startFileTransfer = useAppStore((s) => s.startFileTransfer);
  const acceptFileTransfer = useAppStore((s) => s.acceptFileTransfer);
  const rejectFileTransfer = useAppStore((s) => s.rejectFileTransfer);
  const cancelFileTransfer = useAppStore((s) => s.cancelFileTransfer);
  const startCall = useAppStore((s) => s.startCall);
  const peerSafetyByUser = useAppStore((s) => s.peerSafetyByUser);
  const refreshPeerSafetyNumber = useAppStore((s) => s.refreshPeerSafetyNumber);
  const verifyPeerSafetyNumber = useAppStore((s) => s.verifyPeerSafetyNumber);
  const unverifyPeerSafetyNumber = useAppStore((s) => s.unverifyPeerSafetyNumber);

  const conversation: Conversation = useMemo(
    () =>
      conversations.find((c) => c.id === chatId) ?? {
        id: chatId,
        name: "Conversation",
        username: "",
        avatar: "",
        lastMessage: "",
        timestamp: "Now",
        unread: false,
        unreadCount: 0,
        online: false,
        isTyping: false,
        isBlockedByMe: false,
        isBlockedByPeer: false,
      },
    [conversations, chatId]
  );

  const messages = messagesByChat[chatId] ?? [];
  const transfers = fileTransfersByChat[chatId] ?? [];
  const hasMore = Boolean(messageHasMoreByChat[chatId]);
  const loadingMore = Boolean(loadingMoreByChat[chatId]);
  const isBlocked = Boolean(
    conversation.isBlockedByMe || conversation.isBlockedByPeer
  );

  const [draft, setDraft] = useState("");
  const [composerFocused, setComposerFocused] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [rtcNotice, setRtcNotice] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [selectedMessage, setSelectedMessage] = useState<Message | null>(null);
  const [pinModalMode, setPinModalMode] = useState<"setup" | "restore" | null>(
    null
  );
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [safetyCopied, setSafetyCopied] = useState(false);
  const [compareInput, setCompareInput] = useState("");

  const safetyStatus = conversation.peerId
    ? peerSafetyByUser[conversation.peerId]
    : undefined;
  const listRef = useRef<FlatList>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSentRef = useRef(0);

  const handlePickEncryptedImage = async () => {
    setRtcNotice(null);
    setAttachOpen(false);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.85,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const rawBytes = await readFileAsBytes(asset.file || asset.uri);
      const sendRes = await sendAttachmentMessage(chatId, {
        name: asset.fileName || `image-${Date.now()}.jpg`,
        mimeType: asset.mimeType || "image/jpeg",
        rawBytes,
        caption: draft.trim(),
        replyToId: replyingTo?.id,
        localUri: asset.uri,
      });
      if (!sendRes.ok) {
        setRtcNotice(sendRes.error || "Failed to send encrypted image");
      } else {
        setDraft("");
        setReplyingTo(null);
      }
    } catch (err) {
      setRtcNotice(
        err instanceof Error ? err.message : "Could not attach image"
      );
    }
  };

  const handlePickEncryptedDocument = async () => {
    setRtcNotice(null);
    setAttachOpen(false);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const rawBytes = await readFileAsBytes(asset.file || asset.uri);
      const sendRes = await sendAttachmentMessage(chatId, {
        name: asset.name || "attachment",
        mimeType: asset.mimeType || "application/octet-stream",
        rawBytes,
        caption: draft.trim(),
        replyToId: replyingTo?.id,
        localUri: asset.uri,
      });
      if (!sendRes.ok) {
        setRtcNotice(sendRes.error || "Failed to send encrypted file");
      } else {
        setDraft("");
        setReplyingTo(null);
      }
    } catch (err) {
      setRtcNotice(
        err instanceof Error ? err.message : "Could not attach file"
      );
    }
  };

  const handlePinSubmit = async () => {
    if (!pinModalMode) return;
    setPinBusy(true);
    setPinError(null);
    const res =
      pinModalMode === "restore"
        ? await restoreKeyBackupPin(pinInput)
        : await setupKeyBackupPin(pinInput);
    setPinBusy(false);
    if (!res.ok) {
      setPinError(res.error || "Failed to process Recovery PIN");
      return;
    }
    setPinInput("");
    setPinModalMode(null);
  };

  const handleStartCall = async (mode: CallMode) => {
    setRtcNotice(null);
    const res = await startCall(chatId, mode);
    if (!res.ok) {
      setRtcNotice(res.error || "Could not start call.");
    }
  };

  const handlePickFileForP2p = () => {
    setRtcNotice(null);
    if (!conversation.peerId) return;
    if (!conversation.online) {
      setRtcNotice(`${conversation.name} must be online for direct P2P transfer.`);
      return;
    }
    if (Platform.OS !== "web" || typeof document === "undefined") {
      setRtcNotice("Direct P2P file transfer is currently supported on web.");
      return;
    }
    if (!webrtcTransferManager.isSupported()) {
      setRtcNotice("WebRTC is unavailable in this browser.");
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file || !conversation.peerId) return;
      setAttachOpen(false);
      void startFileTransfer(chatId, conversation.peerId, file).then((res) => {
        if (!res.ok) {
          setRtcNotice(res.error || "Failed to offer file.");
        }
      });
    };
    input.click();
  };

  useEffect(() => {
    setActiveChatId(chatId);
    void loadConversationMessages(chatId);
    markChatRead(chatId);
    if (!conversations.some((c) => c.id === chatId)) {
      void loadChatData();
    }

    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      setTyping(chatId, false);
      setActiveChatId(null);
    };
  }, [chatId]);

  const hasText = draft.trim().length > 0;

  const handleDraftChange = (text: string) => {
    setDraft(text);
    const nonEmpty = text.trim().length > 0;
    const now = Date.now();
    if (nonEmpty) {
      if (now - lastTypingSentRef.current > 1200) {
        setTyping(chatId, true);
        lastTypingSentRef.current = now;
      }
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        setTyping(chatId, false);
        lastTypingSentRef.current = 0;
      }, 1800);
    } else {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      setTyping(chatId, false);
      lastTypingSentRef.current = 0;
    }
  };

  const sendText = (text: string) => {
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    setTyping(chatId, false);
    lastTypingSentRef.current = 0;

    if (editingMessage) {
      void editMessage(chatId, editingMessage.id, text).then((res) => {
        if (!res.ok && res.error) {
          setRtcNotice(res.error);
        }
      });
      setEditingMessage(null);
      return;
    }

    sendMessage(chatId, text, undefined, { replyToId: replyingTo?.id });
    setReplyingTo(null);
    setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true });
    }, 60);
  };

  const handleActionPress = () => {
    if (!hasText || isBlocked) return;
    sendText(draft);
    setDraft("");
  };

  return (
    <View style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={[styles.shell, embedded && styles.shellEmbedded]}>
          {/* Ink-Bordered Sticky Header */}
          <View
            style={[
              styles.header,
              embedded
                ? [
                    styles.headerEmbedded,
                    { backgroundColor: colors.surfaceContainerLowest + "EA" },
                    webBlur(12),
                    inkShadow("md", colors.ink),
                  ]
                : [
                    {
                      backgroundColor: colors.surface + "DC",
                      borderBottomColor: colors.ink,
                    },
                    webBlur(12),
                  ],
            ]}
          >
            <View style={styles.headerLeft}>
              {!embedded ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Back to conversations"
                  onPress={() => router.back()}
                  style={({ pressed }) => [
                    styles.iconCircle,
                    { backgroundColor: colors.surfaceContainer },
                    inkShadow("sm", colors.ink),
                    pressed && { transform: [{ scale: 0.94 }] },
                  ]}
                >
                  <MaterialIcons
                    name="arrow-back"
                    size={20}
                    color={colors.onSurface}
                  />
                </Pressable>
              ) : null}

              <Avatar
                uri={conversation.avatar}
                name={conversation.name}
                size={40}
                online={conversation.online}
                inkBorder
              />

              <View style={styles.headerMeta}>
                <View style={styles.nameRow}>
                  <Text
                    style={[styles.contactName, { color: colors.onSurface }]}
                    numberOfLines={1}
                  >
                    {conversation.name}
                  </Text>
                  {conversation.online ? (
                    <View
                      style={[
                        styles.onlinePill,
                        { backgroundColor: colors.secondaryContainer },
                      ]}
                    >
                      <Text
                        style={[
                          styles.onlinePillText,
                          { color: colors.onSecondary },
                        ]}
                      >
                        Online
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[styles.handle, { color: colors.primary }]}>
                  {conversation.username}
                </Text>
              </View>
            </View>

            <View style={styles.headerActions}>
              {!isBlocked && conversation.peerId ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Audio call"
                    onPress={() => void handleStartCall("audio")}
                    style={({ pressed }) => [
                      styles.iconCircle,
                      { backgroundColor: colors.primaryFixed },
                      inkShadow("sm", colors.ink),
                      pressed && { transform: [{ scale: 0.94 }] },
                    ]}
                  >
                    <MaterialIcons
                      name="call"
                      size={19}
                      color={colors.onPrimaryFixed}
                    />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Video call"
                    onPress={() => void handleStartCall("video")}
                    style={({ pressed }) => [
                      styles.iconCircle,
                      { backgroundColor: colors.secondaryFixed },
                      inkShadow("sm", colors.ink),
                      pressed && { transform: [{ scale: 0.94 }] },
                    ]}
                  >
                    <MaterialIcons
                      name="videocam"
                      size={19}
                      color={colors.onSecondaryFixed}
                    />
                  </Pressable>
                </>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Conversation details"
                onPress={() => setDetailsOpen(true)}
                style={({ pressed }) => [
                  styles.iconCircle,
                  { backgroundColor: colors.surfaceContainer },
                  inkShadow("sm", colors.ink),
                  pressed && { transform: [{ scale: 0.94 }] },
                ]}
              >
                <MaterialIcons
                  name="more-horiz"
                  size={20}
                  color={colors.onSurface}
                />
              </Pressable>
            </View>
          </View>

          {rtcNotice ? (
            <View
              style={[
                styles.rtcNoticeBanner,
                { backgroundColor: colors.tertiaryFixed },
              ]}
            >
              <Text
                style={[styles.rtcNoticeText, { color: colors.onTertiaryFixed }]}
              >
                {rtcNotice}
              </Text>
              <Pressable onPress={() => setRtcNotice(null)}>
                <MaterialIcons
                  name="close"
                  size={16}
                  color={colors.onTertiaryFixed}
                />
              </Pressable>
            </View>
          ) : null}

          <OfflineStatusBanner />

          {safetyStatus?.keyChanged ? (
            <Pressable
              onPress={() => {
                setCompareInput("");
                setVerifyOpen(true);
              }}
              style={[
                styles.rtcNoticeBanner,
                { backgroundColor: colors.tertiaryFixed },
              ]}
            >
              <Text
                style={[styles.rtcNoticeText, { color: colors.onTertiaryFixed }]}
              >
                Security code changed for {conversation.name} — tap to verify
              </Text>
              <MaterialIcons
                name="verified-user"
                size={16}
                color={colors.onTertiaryFixed}
              />
            </Pressable>
          ) : null}

          {needsKeyRestore ? (
            <Pressable
              onPress={() => {
                setPinInput("");
                setPinError(null);
                setPinModalMode("restore");
              }}
              style={[
                styles.rtcNoticeBanner,
                { backgroundColor: colors.tertiaryFixed },
              ]}
            >
              <Text
                style={[styles.rtcNoticeText, { color: colors.onTertiaryFixed }]}
              >
                New device detected — tap to restore E2EE Recovery PIN for older messages
              </Text>
              <MaterialIcons
                name="key"
                size={16}
                color={colors.onTertiaryFixed}
              />
            </Pressable>
          ) : hasKeyBackup === false && !keyBackupPromptDismissed ? (
            <View
              style={[
                styles.rtcNoticeBanner,
                { backgroundColor: colors.primaryFixed },
              ]}
            >
              <Pressable
                style={{ flex: 1 }}
                onPress={() => {
                  setPinInput("");
                  setPinError(null);
                  setPinModalMode("setup");
                }}
              >
                <Text
                  style={[styles.rtcNoticeText, { color: colors.onPrimaryFixed }]}
                >
                  E2EE active — tap to set a Recovery PIN to back up your keys
                </Text>
              </Pressable>
              <Pressable onPress={dismissKeyBackupPrompt}>
                <MaterialIcons
                  name="close"
                  size={16}
                  color={colors.onPrimaryFixed}
                />
              </Pressable>
            </View>
          ) : null}

          {/* Thread */}
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.threadContent}
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={
              <View style={styles.threadHeader}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    if (conversation.peerId) {
                      void refreshPeerSafetyNumber(conversation.peerId);
                    }
                    setCompareInput("");
                    setVerifyOpen(true);
                  }}
                  style={styles.e2eeRow}
                >
                  <MaterialIcons
                    name={safetyStatus?.verified ? "verified-user" : "lock"}
                    size={14}
                    color={
                      safetyStatus?.keyChanged
                        ? colors.tertiary
                        : colors.primary
                    }
                  />
                  <Text
                    style={[
                      styles.e2eeText,
                      {
                        color: safetyStatus?.keyChanged
                          ? colors.tertiary
                          : colors.primary,
                      },
                    ]}
                  >
                    {safetyStatus?.verified
                      ? "End-to-end encrypted • Verified ✓"
                      : safetyStatus?.keyChanged
                      ? "Safety number changed — Tap to verify"
                      : "End-to-end encrypted (Double Ratchet) • Verify"}
                  </Text>
                </Pressable>

                {hasMore ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={loadingMore}
                    onPress={() => void loadEarlierMessages(chatId)}
                    style={({ pressed }) => [
                      styles.loadEarlierBtn,
                      { backgroundColor: colors.surfaceContainer },
                      inkShadow("sm", colors.ink),
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <Text
                      style={[
                        styles.loadEarlierText,
                        { color: colors.primary },
                      ]}
                    >
                      {loadingMore
                        ? "Loading earlier messages..."
                        : "Load earlier messages"}
                    </Text>
                  </Pressable>
                ) : null}

                <View style={styles.dividerRow}>
                  <View
                    style={[
                      styles.line,
                      { backgroundColor: colors.outlineVariant + "70" },
                    ]}
                  />
                  <View
                    style={[
                      styles.todayPill,
                      { backgroundColor: colors.surfaceContainer },
                    ]}
                  >
                    <Text
                      style={[
                        styles.todayText,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      CONVERSATION
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.line,
                      { backgroundColor: colors.outlineVariant + "70" },
                    ]}
                  />
                </View>
              </View>
            }
            ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
            renderItem={({ item, index }) => {
              const nextMsg = messages[index + 1];
              const isGroupedWithNext =
                nextMsg &&
                nextMsg.isOwn === item.isOwn &&
                nextMsg.timestamp === item.timestamp &&
                nextMsg.status !== "failed";

              return (
                <MessageBubble
                  message={item}
                  peerName={conversation.name}
                  showMeta={!isGroupedWithNext}
                  onRetry={(msg) =>
                    retryMessage(chatId, msg.clientMsgId || msg.id)
                  }
                  onLongPress={(msg) => setSelectedMessage(msg)}
                  onReactionPress={(msg, emoji) =>
                    void toggleReaction(chatId, msg.id, emoji)
                  }
                />
              );
            }}
            ListFooterComponent={
              <View style={styles.footerStack}>
                {transfers.map((tx) => (
                  <FileTransferCard
                    key={tx.transferId}
                    transfer={tx}
                    onAccept={(tid) => void acceptFileTransfer(tid)}
                    onReject={(tid) => rejectFileTransfer(tid)}
                    onCancel={(tid) => cancelFileTransfer(tid)}
                  />
                ))}
                {conversation.isTyping ? (
                  <View style={styles.typingWrap}>
                    <TypingIndicator name={conversation.name} />
                  </View>
                ) : null}
              </View>
            }
          />

          {/* Quick Reaction & Attachment Tray */}
          {attachOpen && !isBlocked ? (
            <View
              style={[
                styles.attachTray,
                {
                  backgroundColor: colors.surfaceContainerLow,
                  borderTopColor: colors.ink,
                },
              ]}
            >
              <Pressable
                onPress={() => void handlePickEncryptedImage()}
                style={({ pressed }) => [
                  styles.attachChip,
                  styles.p2pChip,
                  { backgroundColor: colors.primaryFixed },
                  inkShadow("sm", colors.ink),
                  pressed && { transform: [{ scale: 0.95 }] },
                ]}
              >
                <MaterialIcons
                  name="image"
                  size={15}
                  color={colors.onPrimaryFixed}
                />
                <Text
                  style={[
                    styles.attachChipText,
                    { color: colors.onPrimaryFixed },
                  ]}
                >
                  Encrypted Photo
                </Text>
              </Pressable>
              <Pressable
                onPress={() => void handlePickEncryptedDocument()}
                style={({ pressed }) => [
                  styles.attachChip,
                  styles.p2pChip,
                  { backgroundColor: colors.tertiaryFixed },
                  inkShadow("sm", colors.ink),
                  pressed && { transform: [{ scale: 0.95 }] },
                ]}
              >
                <MaterialIcons
                  name="attach-file"
                  size={15}
                  color={colors.onTertiaryFixed}
                />
                <Text
                  style={[
                    styles.attachChipText,
                    { color: colors.onTertiaryFixed },
                  ]}
                >
                  Encrypted File (≤25MB)
                </Text>
              </Pressable>
              <Pressable
                onPress={handlePickFileForP2p}
                style={({ pressed }) => [
                  styles.attachChip,
                  styles.p2pChip,
                  { backgroundColor: colors.secondaryFixed },
                  inkShadow("sm", colors.ink),
                  pressed && { transform: [{ scale: 0.95 }] },
                ]}
              >
                <MaterialIcons
                  name="bolt"
                  size={15}
                  color={colors.onSecondaryFixed}
                />
                <Text
                  style={[
                    styles.attachChipText,
                    { color: colors.onSecondaryFixed },
                  ]}
                >
                  1GB P2P Transfer
                </Text>
              </Pressable>
              {QUICK_REACTIONS.map((item) => (
                <Pressable
                  key={item}
                  onPress={() => {
                    sendText(item);
                    setAttachOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.attachChip,
                    { backgroundColor: colors.primaryFixed },
                    inkShadow("sm", colors.ink),
                    pressed && { transform: [{ scale: 0.95 }] },
                  ]}
                >
                  <Text
                    style={[
                      styles.attachChipText,
                      { color: colors.onPrimaryFixed },
                    ]}
                  >
                    {item}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          {!isBlocked && (replyingTo || editingMessage) ? (
            <View
              style={[
                styles.contextBanner,
                {
                  backgroundColor: colors.surfaceContainerLow,
                  borderTopColor: colors.ink,
                },
              ]}
            >
              <View style={styles.contextBannerTextWrap}>
                <Text
                  style={[
                    styles.contextBannerTitle,
                    { color: colors.primary },
                  ]}
                >
                  {editingMessage
                    ? "Editing message"
                    : `Replying to ${
                        replyingTo?.isOwn ? "yourself" : conversation.name
                      }`}
                </Text>
                <Text
                  style={[
                    styles.contextBannerSub,
                    { color: colors.onSurfaceVariant },
                  ]}
                  numberOfLines={1}
                >
                  {editingMessage
                    ? editingMessage.text
                    : replyingTo?.text || "Attachment"}
                </Text>
              </View>
              <Pressable
                accessibilityLabel="Cancel reply or edit"
                onPress={() => {
                  setReplyingTo(null);
                  if (editingMessage) {
                    setEditingMessage(null);
                    setDraft("");
                  }
                }}
              >
                <MaterialIcons
                  name="close"
                  size={18}
                  color={colors.onSurfaceVariant}
                />
              </Pressable>
            </View>
          ) : null}

          {/* Ink-Bordered Composer Bar or Blocked Banner */}
          {isBlocked ? (
            <View
              style={[
                styles.blockedBanner,
                {
                  backgroundColor: colors.surfaceContainerLow,
                  borderTopColor: colors.ink,
                },
              ]}
            >
              <Text
                style={[styles.blockedText, { color: colors.onSurfaceVariant }]}
              >
                {conversation.isBlockedByMe
                  ? "You blocked this user."
                  : "Messaging is unavailable for this conversation."}
              </Text>
              {conversation.isBlockedByMe && conversation.peerId ? (
                <InkButton
                  label="Unblock"
                  variant="softPurple"
                  size="sm"
                  onPress={() => void unblockUser(conversation.peerId!)}
                />
              ) : null}
            </View>
          ) : (
            <View
              style={[
                styles.composerBar,
                embedded
                  ? [
                      styles.composerBarEmbedded,
                      { backgroundColor: colors.surfaceContainerLowest + "EA" },
                      webBlur(12),
                      inkShadow("md", colors.ink),
                    ]
                  : [
                      {
                        backgroundColor: colors.surface + "DC",
                        borderTopColor: colors.ink,
                      },
                      webBlur(12),
                    ],
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Quick reactions"
                onPress={() => setAttachOpen((v) => !v)}
                style={({ pressed }) => [
                  styles.composerCircle,
                  {
                    backgroundColor: attachOpen
                      ? colors.tertiaryFixed
                      : colors.surfaceContainer,
                  },
                  inkShadow("sm", colors.ink),
                  pressed && { transform: [{ scale: 0.94 }] },
                ]}
              >
                <MaterialIcons
                  name={attachOpen ? "close" : "add"}
                  size={20}
                  color={
                    attachOpen ? colors.onTertiaryFixed : colors.onSurface
                  }
                />
              </Pressable>

              <View
                style={[
                  styles.inputPill,
                  { backgroundColor: colors.surfaceContainerLow },
                  inkShadow("sm", composerFocused ? colors.primary : colors.ink),
                ]}
              >
                <TextInput
                  value={draft}
                  onChangeText={handleDraftChange}
                  onFocus={() => setComposerFocused(true)}
                  onBlur={() => setComposerFocused(false)}
                  onSubmitEditing={handleActionPress}
                  returnKeyType="send"
                  placeholder={embedded ? `Write a message to ${conversation.name}...` : "Write a message..."}
                  placeholderTextColor={colors.outline}
                  style={[styles.composerInput, { color: colors.onSurface }]}
                />
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send message"
                disabled={!hasText}
                onPress={handleActionPress}
                style={({ pressed }) => [
                  styles.composerCircle,
                  {
                    backgroundColor: hasText
                      ? colors.secondaryContainer
                      : colors.surfaceContainer,
                    opacity: hasText ? 1 : 0.55,
                  },
                  hasText && webGradient(grads.primaryAction),
                  inkShadow("sm", colors.ink),
                  pressed && hasText && { transform: [{ scale: 0.94 }] },
                ]}
              >
                <MaterialIcons
                  name="arrow-upward"
                  size={20}
                  color={
                    hasText
                      ? colors.onSecondaryContainer
                      : colors.onSurfaceVariant
                  }
                />
              </Pressable>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>

      <InkModal
        visible={selectedMessage !== null}
        title="Message Actions"
        badge="E2EE THREAD"
        onClose={() => setSelectedMessage(null)}
      >
        {selectedMessage ? (
          <View style={styles.msgActionsWrap}>
            <View style={styles.emojiPickerRow}>
              {MESSAGE_REACTION_EMOJIS.map((emoji) => (
                <Pressable
                  key={emoji}
                  onPress={() => {
                    void toggleReaction(chatId, selectedMessage.id, emoji);
                    setSelectedMessage(null);
                  }}
                  style={({ pressed }) => [
                    styles.emojiChoiceBtn,
                    { backgroundColor: colors.surfaceContainerLow },
                    pressed && { transform: [{ scale: 0.9 }] },
                  ]}
                >
                  <Text style={{ fontSize: 20 }}>{emoji}</Text>
                </Pressable>
              ))}
            </View>

            <InkButton
              label="Reply"
              variant="softPurple"
              size="md"
              onPress={() => {
                setEditingMessage(null);
                setReplyingTo(selectedMessage);
                setSelectedMessage(null);
              }}
              fullWidth
            />

            {selectedMessage.isOwn &&
            !selectedMessage.deletedAt &&
            (!selectedMessage.createdAt ||
              Date.now() - new Date(selectedMessage.createdAt).getTime() <=
                EDIT_WINDOW_MS) ? (
              <InkButton
                label="Edit Message"
                variant="surface"
                size="md"
                onPress={() => {
                  setReplyingTo(null);
                  setEditingMessage(selectedMessage);
                  setDraft(selectedMessage.text);
                  setSelectedMessage(null);
                }}
                fullWidth
              />
            ) : null}

            {selectedMessage.isOwn && !selectedMessage.deletedAt ? (
              <InkButton
                label="Delete for Everyone"
                variant="softPink"
                size="md"
                onPress={() => {
                  const targetId = selectedMessage.id;
                  setSelectedMessage(null);
                  void deleteMessage(chatId, targetId).then((res) => {
                    if (!res.ok && res.error) setRtcNotice(res.error);
                  });
                }}
                fullWidth
              />
            ) : null}
          </View>
        ) : null}
      </InkModal>

      <InkModal
        visible={pinModalMode !== null}
        title={
          pinModalMode === "restore"
            ? "Restore E2EE Keys"
            : "Set Recovery PIN"
        }
        badge="E2EE BACKUP"
        onClose={() => {
          setPinModalMode(null);
          setPinError(null);
        }}
      >
        <Text style={[styles.detailText, { color: colors.onSurfaceVariant }]}>
          {pinModalMode === "restore"
            ? "Enter the Recovery PIN you set earlier to decrypt older messages on this device."
            : "Protect your X25519 key backup with a Recovery PIN (4+ characters) so new devices can decrypt past messages."}
        </Text>
        <TextInput
          value={pinInput}
          onChangeText={(val) => {
            setPinInput(val);
            setPinError(null);
          }}
          secureTextEntry
          placeholder="Enter Recovery PIN or passphrase"
          placeholderTextColor={colors.outline}
          style={[
            styles.pinInput,
            {
              backgroundColor: colors.surfaceContainerLow,
              color: colors.onSurface,
            },
            inkShadow("sm", colors.ink),
          ]}
        />
        {pinError ? (
          <Text style={[styles.pinErrorText, { color: colors.error }]}>
            {pinError}
          </Text>
        ) : null}
        <InkButton
          label={
            pinBusy
              ? "Working..."
              : pinModalMode === "restore"
              ? "Restore Keys"
              : "Save Encrypted Backup"
          }
          variant="primary"
          size="md"
          disabled={pinBusy}
          onPress={() => void handlePinSubmit()}
          fullWidth
        />
      </InkModal>

      <InkModal
        visible={detailsOpen}
        title={conversation.name}
        badge="1-TO-1 DIRECT THREAD"
        onClose={() => setDetailsOpen(false)}
      >
        <Text style={[styles.detailText, { color: colors.onSurfaceVariant }]}>
          {conversation.username} • Private 1-to-1 conversation on KRYPT.
        </Text>
        {conversation.peerId ? (
          <InkButton
            label={
              safetyStatus?.verified
                ? "Safety Number (Verified ✓)"
                : safetyStatus?.keyChanged
                ? "Verify Safety Number (Changed!)"
                : "Verify Safety Number"
            }
            variant={safetyStatus?.keyChanged ? "softPink" : "surface"}
            size="md"
            onPress={() => {
              setDetailsOpen(false);
              void refreshPeerSafetyNumber(conversation.peerId!);
              setCompareInput("");
              setVerifyOpen(true);
            }}
            fullWidth
          />
        ) : null}
        <InkButton
          label="Open Settings & Privacy"
          variant="softPurple"
          size="md"
          onPress={() => {
            setDetailsOpen(false);
            router.push("/settings");
          }}
          fullWidth
        />
        {conversation.peerId ? (
          <InkButton
            label={
              conversation.isBlockedByMe ? "Unblock User" : "Block User"
            }
            variant={conversation.isBlockedByMe ? "surface" : "softPink"}
            size="md"
            onPress={async () => {
              if (conversation.isBlockedByMe) {
                await unblockUser(conversation.peerId!);
              } else {
                await blockUser(conversation.peerId!);
              }
              setDetailsOpen(false);
            }}
            fullWidth
          />
        ) : null}
        <InkButton
          label="Clear Messages"
          variant="softPink"
          size="md"
          onPress={() => {
            void clearChatMessages(chatId);
            setDetailsOpen(false);
          }}
          fullWidth
        />
      </InkModal>

      <InkModal
        visible={verifyOpen}
        title="Verify Safety Number"
        badge={
          safetyStatus?.verified
            ? "VERIFIED ✓"
            : safetyStatus?.keyChanged
            ? "KEY CHANGED"
            : "X3DH / DOUBLE RATCHET"
        }
        onClose={() => setVerifyOpen(false)}
      >
        {safetyStatus ? (
          <View style={styles.safetyModalBody}>
            <Text style={[styles.detailText, { color: colors.onSurfaceVariant }]}>
              Compare this QR code or 60-digit number with {conversation.name} to confirm your conversation is end-to-end encrypted without interception.
            </Text>

            <View style={styles.safetyQrWrap}>
              <ProfileQrMatrix seed={safetyStatus.safetyNumber} size={96} />
            </View>

            <View
              style={[
                styles.safetyBlocksBox,
                { backgroundColor: colors.surfaceContainerLow },
              ]}
            >
              {[0, 4, 8].map((startIdx) => (
                <View key={startIdx} style={styles.safetyRow}>
                  {safetyStatus.blocks.slice(startIdx, startIdx + 4).map((blk, i) => (
                    <Text
                      key={i}
                      style={[styles.safetyDigitBlock, { color: colors.onSurface }]}
                    >
                      {blk}
                    </Text>
                  ))}
                </View>
              ))}
            </View>

            <InkButton
              label={safetyCopied ? "Copied 60-digit number!" : "Copy Safety Number"}
              variant="softPurple"
              size="sm"
              onPress={async () => {
                await Clipboard.setStringAsync(safetyStatus.blocks.join(" "));
                setSafetyCopied(true);
                setTimeout(() => setSafetyCopied(false), 2000);
              }}
              fullWidth
            />

            <TextInput
              value={compareInput}
              onChangeText={setCompareInput}
              placeholder="Paste peer's 60-digit code to compare..."
              placeholderTextColor={colors.outline}
              style={[
                styles.pinInput,
                {
                  backgroundColor: colors.surfaceContainerLow,
                  color: colors.onSurface,
                },
                inkShadow("sm", colors.ink),
              ]}
            />

            {compareInput.replace(/\D/g, "").length > 0 ? (
              <Text
                style={[
                  styles.pinErrorText,
                  {
                    color:
                      compareInput.replace(/\D/g, "") ===
                      safetyStatus.safetyNumber
                        ? colors.primary
                        : colors.error,
                  },
                ]}
              >
                {compareInput.replace(/\D/g, "") === safetyStatus.safetyNumber
                  ? "✓ Exact match — keys match your peer's device!"
                  : compareInput.replace(/\D/g, "").length < 60
                  ? `${compareInput.replace(/\D/g, "").length}/60 digits entered...`
                  : "✗ Safety number does not match!"}
              </Text>
            ) : null}

            <InkButton
              label={
                safetyStatus.verified
                  ? "Clear Verified Status"
                  : "Mark as Verified"
              }
              variant={safetyStatus.verified ? "surface" : "primary"}
              size="md"
              onPress={async () => {
                if (!conversation.peerId) return;
                if (safetyStatus.verified) {
                  await unverifyPeerSafetyNumber(conversation.peerId);
                } else {
                  await verifyPeerSafetyNumber(conversation.peerId);
                }
              }}
              fullWidth
            />
          </View>
        ) : (
          <Text style={[styles.detailText, { color: colors.onSurfaceVariant }]}>
            {conversation.peerId
              ? "Waiting for peer device keys to sync. Try refreshing once online."
              : "Peer identity is unavailable for this conversation."}
          </Text>
        )}
      </InkModal>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  shell: {
    flex: 1,
    width: "100%",
    maxWidth: 448,
    alignSelf: "center",
  },
  shellEmbedded: {
    maxWidth: "100%",
    paddingHorizontal: 24,
    paddingVertical: 18,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 2,
    gap: 10,
  },
  headerEmbedded: {
    borderBottomWidth: 0,
    borderRadius: Radii.xxl,
    paddingHorizontal: 20,
    paddingVertical: 14,
    marginBottom: 12,
  },
  headerLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 0,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  headerMeta: {
    flex: 1,
    minWidth: 0,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  contactName: {
    fontFamily: FontFamilies.heading,
    fontSize: 17,
    lineHeight: 22,
    flexShrink: 1,
  },
  onlinePill: {
    borderRadius: Radii.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  onlinePillText: {
    fontFamily: FontFamilies.heading,
    fontSize: 10,
    lineHeight: 13,
  },
  handle: {
    fontFamily: FontFamilies.bodySemi,
    fontSize: 12,
    lineHeight: 16,
  },
  threadContent: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 24,
  },
  threadHeader: {
    gap: 14,
    marginBottom: 18,
  },
  e2eeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  e2eeText: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  line: {
    flex: 1,
    height: 1,
  },
  todayPill: {
    borderRadius: Radii.full,
    paddingHorizontal: 12,
    paddingVertical: 3,
  },
  todayText: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.4,
  },
  typingWrap: {
    marginTop: 16,
  },
  composerBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 2,
    gap: 8,
  },
  composerBarEmbedded: {
    borderTopWidth: 0,
    borderRadius: Radii.full,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 8,
  },
  composerCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  inputPill: {
    flex: 1,
    borderRadius: Radii.full,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  composerInput: {
    fontFamily: FontFamilies.body,
    fontSize: 14,
    padding: 0,
    ...webNoOutline,
  },
  attachTray: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 2,
  },
  attachChip: {
    borderRadius: Radii.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  attachChipText: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
  },
  detailText: {
    fontFamily: FontFamilies.body,
    fontSize: 14,
    lineHeight: 20,
  },
  loadEarlierBtn: {
    alignSelf: "center",
    borderRadius: Radii.full,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  loadEarlierText: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
  },
  blockedBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: 2,
  },
  blockedText: {
    flex: 1,
    fontFamily: FontFamilies.bodySemi,
    fontSize: 13,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  rtcNoticeBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  rtcNoticeText: {
    flex: 1,
    fontFamily: FontFamilies.bodySemi,
    fontSize: 12,
  },
  footerStack: {
    gap: 10,
    marginTop: 12,
  },
  p2pChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  contextBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderTopWidth: 2,
  },
  contextBannerTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  contextBannerTitle: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
  },
  contextBannerSub: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    lineHeight: 16,
  },
  msgActionsWrap: {
    gap: 10,
  },
  emojiPickerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 6,
  },
  emojiChoiceBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  pinInput: {
    borderRadius: Radii.xl,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: FontFamilies.body,
    fontSize: 14,
    ...webNoOutline,
  },
  pinErrorText: {
    fontFamily: FontFamilies.bodySemi,
    fontSize: 13,
  },
  safetyModalBody: {
    gap: 12,
  },
  safetyQrWrap: {
    alignItems: "center",
    paddingVertical: 4,
  },
  safetyBlocksBox: {
    borderRadius: Radii.xl,
    padding: 14,
    gap: 8,
  },
  safetyRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  safetyDigitBlock: {
    fontFamily: FontFamilies.heading,
    fontSize: 14,
    letterSpacing: 0.6,
  },
});
