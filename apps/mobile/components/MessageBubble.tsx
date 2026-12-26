import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { FontFamilies, inkShadow, Radii } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";
import { Message } from "../types";

interface MessageBubbleProps {
  message: Message;
  showMeta?: boolean;
}

export function MessageBubble({ message, showMeta = true }: MessageBubbleProps) {
  const colors = useThemeColors();
  const isOwn = message.isOwn;

  return (
    <View
      style={[
        styles.wrapper,
        isOwn ? styles.alignEnd : styles.alignStart,
      ]}
    >
      <View
        style={[
          styles.bubble,
          {
            backgroundColor: isOwn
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
              color: isOwn
                ? colors.onSecondaryContainer
                : colors.onPrimaryFixed,
            },
          ]}
        >
          {message.text}
        </Text>
      </View>

      {showMeta ? (
        <View style={[styles.meta, isOwn ? styles.metaEnd : styles.metaStart]}>
          <Text style={[styles.time, { color: colors.outline }]}>
            {message.timestamp}
          </Text>
          {isOwn ? (
            <MaterialIcons
              name={message.status === "read" ? "done-all" : "done"}
              size={15}
              color={
                message.status === "read" ? colors.secondary : colors.primary
              }
            />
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
