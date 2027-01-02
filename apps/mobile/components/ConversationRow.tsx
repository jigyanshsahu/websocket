import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { FontFamilies, InkGradients, Radii, webBlur, webGradient } from "../constants/theme";
import { useAppStore, useThemeColors } from "../store/useAppStore";
import { Conversation } from "../types";
import { Avatar } from "./Avatar";

interface ConversationRowProps {
  conversation: Conversation;
  onPress: () => void;
  highlighted?: boolean;
}

export function ConversationRow({
  conversation,
  onPress,
  highlighted = false,
}: ConversationRowProps) {
  const colors = useThemeColors();
  const appearance = useAppStore((s) => s.settings.appearance);
  const grads = appearance === "dark" ? InkGradients.dark : InkGradients.light;
  const showPreviews = useAppStore((s) => s.settings.messagePreviews);
  const pendingCount = useAppStore(
    (s) =>
      s.outboxQueue.filter(
        (q) => q.type === "send_message" && q.chatId === conversation.id
      ).length
  );
  const unreadCount = conversation.unreadCount ?? (conversation.unread ? 1 : 0);

  const previewText = conversation.isTyping
    ? "Typing…"
    : conversation.isBlockedByMe
    ? "Blocked contact"
    : !showPreviews && unreadCount > 0
    ? "New message (preview hidden)"
    : !showPreviews
    ? "Message preview hidden"
    : conversation.lastMessage;

  const rowBg = highlighted
    ? colors.secondaryFixed + "CC"
    : conversation.unread
    ? colors.surfaceContainerLowest + "EB"
    : colors.surfaceContainerLow + "D8";

  const timeColor = conversation.unread
    ? conversation.unreadAccent === "tertiary"
      ? colors.tertiary
      : colors.secondary
    : colors.outline;

  const dotColor =
    conversation.unreadAccent === "tertiary"
      ? colors.tertiaryContainer
      : colors.secondaryContainer;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: rowBg },
        highlighted && webGradient(grads.highlightCard),
        webBlur(8),
        pressed && { opacity: 0.9, transform: [{ scale: 0.985 }] },
      ]}
    >
      <Avatar
        uri={conversation.avatar}
        name={conversation.name}
        size={56}
        online={conversation.online}
      />

      <View style={styles.content}>
        <View style={styles.topLine}>
          <View style={styles.nameCluster}>
            {conversation.isGroup ? (
              <MaterialIcons
                name="groups"
                size={16}
                color={colors.secondary}
                style={{ marginRight: 4 }}
              />
            ) : null}
            <Text
              style={[styles.name, { color: colors.onSurface }]}
              numberOfLines={1}
            >
              {conversation.name}
            </Text>
          </View>
          <Text
            style={[
              styles.time,
              {
                color: timeColor,
                fontFamily: conversation.unread
                  ? FontFamilies.bodyBold
                  : FontFamilies.body,
              },
            ]}
          >
            {conversation.timestamp}
          </Text>
        </View>

        {conversation.isGroup ? (
          <Text style={[styles.lastSeen, { color: colors.secondary }]}>
            {conversation.memberCount ?? conversation.members?.length ?? 1} members
            {(conversation.onlineCount ?? 0) > 1
              ? ` · ${conversation.onlineCount} online`
              : ""}
          </Text>
        ) : conversation.lastSeen ? (
          <Text style={[styles.lastSeen, { color: colors.outline }]}>
            {conversation.lastSeen}
          </Text>
        ) : null}

        <View style={styles.bottomLine}>
          <Text
            style={[
              styles.preview,
              {
                color: conversation.isTyping
                  ? colors.secondary
                  : conversation.unread
                  ? colors.onSurface
                  : colors.onSurfaceVariant,
                fontFamily:
                  conversation.isTyping || conversation.unread
                    ? FontFamilies.bodySemi
                    : FontFamilies.body,
              },
            ]}
            numberOfLines={1}
          >
            {previewText}
          </Text>

          {pendingCount > 0 ? (
            <View
              style={[
                styles.pendingBadge,
                { backgroundColor: colors.tertiaryFixed },
              ]}
            >
              <MaterialIcons
                name="cloud-queue"
                size={12}
                color={colors.onTertiaryFixed}
              />
              <Text
                style={[
                  styles.pendingBadgeText,
                  { color: colors.onTertiaryFixed },
                ]}
              >
                Pending{pendingCount > 1 ? ` (${pendingCount})` : ""}
              </Text>
            </View>
          ) : null}

          {conversation.unread ? (
            <View style={[styles.unreadBadge, { backgroundColor: dotColor }]}>
              <Text
                style={[
                  styles.unreadBadgeText,
                  { color: colors.onSecondaryContainer },
                ]}
              >
                {unreadCount > 99 ? "99+" : Math.max(1, unreadCount)}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 14,
    borderRadius: Radii.xl,
  },
  content: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  topLine: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 8,
  },
  nameCluster: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
  },
  name: {
    flexShrink: 1,
    fontFamily: FontFamilies.bodyBold,
    fontSize: 15,
    lineHeight: 20,
  },
  time: {
    fontSize: 12,
    lineHeight: 16,
  },
  lastSeen: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    lineHeight: 16,
  },
  bottomLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  preview: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  unreadBadgeText: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
  },
  pendingBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: Radii.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pendingBadgeText: {
    fontFamily: FontFamilies.heading,
    fontSize: 10,
    lineHeight: 13,
  },
});
