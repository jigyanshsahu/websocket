import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { FontFamilies, Radii } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";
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

  const rowBg = highlighted
    ? colors.primaryFixed + "99"
    : conversation.unread
    ? colors.surfaceContainerLowest
    : colors.surfaceContainerLow;

  const timeColor = conversation.unread
    ? conversation.unreadAccent === "tertiary"
      ? colors.secondary
      : colors.primary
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
          <Text
            style={[styles.name, { color: colors.onSurface }]}
            numberOfLines={1}
          >
            {conversation.name}
          </Text>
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

        {conversation.lastSeen ? (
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
                  ? colors.primary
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
            {conversation.isTyping ? "Typing..." : conversation.lastMessage}
          </Text>

          {conversation.unread ? (
            <View style={[styles.unreadDot, { backgroundColor: dotColor }]} />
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
  name: {
    flex: 1,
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
  unreadDot: {
    width: 11,
    height: 11,
    borderRadius: 6,
  },
});
