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
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar } from "../../components/Avatar";
import { InkButton } from "../../components/InkButton";
import { InkModal } from "../../components/InkModal";
import { MessageBubble } from "../../components/MessageBubble";
import { TypingIndicator } from "../../components/TypingIndicator";
import { FontFamilies, inkShadow, Radii } from "../../constants/theme";
import { useAppStore, useThemeColors } from "../../store/useAppStore";
import { Conversation } from "../../types";

const QUICK_REACTIONS = [
  "🔥 Lit!",
  "✨ Love this",
  "💜 Agreed",
  "👋 Hey!",
];

export default function IndividualChatScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const chatId = Array.isArray(id) ? id[0] : id || "";

  const conversations = useAppStore((s) => s.conversations);
  const messagesByChat = useAppStore((s) => s.messagesByChat);
  const messageHasMoreByChat = useAppStore((s) => s.messageHasMoreByChat);
  const loadingMoreByChat = useAppStore((s) => s.loadingMoreByChat);
  const sendMessage = useAppStore((s) => s.sendMessage);
  const retryMessage = useAppStore((s) => s.retryMessage);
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
  const hasMore = Boolean(messageHasMoreByChat[chatId]);
  const loadingMore = Boolean(loadingMoreByChat[chatId]);
  const isBlocked = Boolean(
    conversation.isBlockedByMe || conversation.isBlockedByPeer
  );

  const [draft, setDraft] = useState("");
  const [attachOpen, setAttachOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const listRef = useRef<FlatList>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSentRef = useRef(0);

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
    sendMessage(chatId, text);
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
    <SafeAreaView
      edges={["top", "bottom"]}
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.shell}>
          {/* Ink-Bordered Sticky Header */}
          <View
            style={[
              styles.header,
              {
                backgroundColor: colors.surface,
                borderBottomColor: colors.ink,
              },
            ]}
          >
            <View style={styles.headerLeft}>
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

          {/* Thread */}
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.threadContent}
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={
              <View style={styles.threadHeader}>
                <View style={styles.e2eeRow}>
                  <MaterialIcons name="forum" size={14} color={colors.primary} />
                  <Text style={[styles.e2eeText, { color: colors.primary }]}>
                    Private direct thread
                  </Text>
                </View>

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
                  showMeta={!isGroupedWithNext}
                  onRetry={(msg) =>
                    retryMessage(chatId, msg.clientMsgId || msg.id)
                  }
                />
              );
            }}
            ListFooterComponent={
              conversation.isTyping ? (
                <View style={styles.typingWrap}>
                  <TypingIndicator name={conversation.name} />
                </View>
              ) : undefined
            }
          />

          {/* Quick Reaction Tray */}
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
                {
                  backgroundColor: colors.surface,
                  borderTopColor: colors.ink,
                },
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
                  inkShadow("sm", colors.ink),
                ]}
              >
                <TextInput
                  value={draft}
                  onChangeText={handleDraftChange}
                  onSubmitEditing={handleActionPress}
                  returnKeyType="send"
                  placeholder="Write a message..."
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
        visible={detailsOpen}
        title={conversation.name}
        badge="1-TO-1 DIRECT THREAD"
        onClose={() => setDetailsOpen(false)}
      >
        <Text style={[styles.detailText, { color: colors.onSurfaceVariant }]}>
          {conversation.username} • Private 1-to-1 conversation on KRYPT.
        </Text>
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
    </SafeAreaView>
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
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 2,
    gap: 10,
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
});
