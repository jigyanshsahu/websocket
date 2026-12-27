import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { FontFamilies, inkShadow, Radii } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";
import { Message } from "../types";

interface MessageBubbleProps {
  message: Message;
  showMeta?: boolean;
  onRetry?: (message: Message) => void;
}

export function MessageBubble({
  message,
  showMeta = true,
  onRetry,
}: MessageBubbleProps) {
  const colors = useThemeColors();
  const isOwn = message.isOwn;
  const isFailed = isOwn && message.status === "failed";

  const statusIcon: keyof typeof MaterialIcons.glyphMap =
    message.status === "failed"
      ? "error-outline"
      : message.status === "sending"
      ? "schedule"
      : message.status === "read" || message.status === "delivered"
      ? "done-all"
      : "done";

  const statusColor =
    message.status === "failed"
      ? colors.error
      : message.status === "read"
      ? colors.secondary
      : message.status === "delivered"
      ? colors.primary
      : colors.outline;

  const bubbleContent = (
    <View
      style={[
        styles.bubble,
        {
          backgroundColor: isFailed
            ? colors.errorContainer
            : isOwn
            ? colors.secondaryContainer
            : colors.primaryFixed,
        },
        isOwn ? styles.ownCorners : styles.otherCorners,
        inkShadow("sm", colors.ink),
      ]}
    >
      <Text
        style={[
          styles.text,
          {
            color: isFailed
              ? colors.onErrorContainer
              : isOwn
              ? colors.onSecondaryContainer
              : colors.onPrimaryFixed,
          },
        ]}
      >
        {message.text}
      </Text>
    </View>
  );

  return (
    <View
      style={[
        styles.wrapper,
        isOwn ? styles.alignEnd : styles.alignStart,
      ]}
    >
      {isFailed && onRetry ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retry sending message"
          onPress={() => onRetry(message)}
          style={({ pressed }) => [pressed && { opacity: 0.85 }]}
        >
          {bubbleContent}
        </Pressable>
      ) : (
        bubbleContent
      )}

      {showMeta || isFailed ? (
        <View style={[styles.meta, isOwn ? styles.metaEnd : styles.metaStart]}>
          <Text
            style={[
              styles.time,
              { color: isFailed ? colors.error : colors.outline },
            ]}
          >
            {isFailed
              ? message.errorMessage || "Failed — tap to retry"
              : message.timestamp}
          </Text>
          {isOwn ? (
            <MaterialIcons name={statusIcon} size={15} color={statusColor} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 4,
    maxWidth: "82%",
  },
  alignStart: {
    alignSelf: "flex-start",
    alignItems: "flex-start",
  },
  alignEnd: {
    alignSelf: "flex-end",
    alignItems: "flex-end",
  },
  bubble: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radii.xl,
  },
  ownCorners: {
    borderTopRightRadius: Radii.sm,
  },
  otherCorners: {
    borderTopLeftRadius: Radii.sm,
  },
  text: {
    fontFamily: FontFamilies.body,
    fontSize: 14,
    lineHeight: 20,
  },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metaStart: {
    paddingLeft: 4,
  },
  metaEnd: {
    paddingRight: 4,
  },
  time: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
  },
});
