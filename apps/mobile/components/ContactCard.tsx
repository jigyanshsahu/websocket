import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { FontFamilies, Radii } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";
import { DiscoverContact } from "../types";
import { Avatar } from "./Avatar";

interface ContactCardProps {
  contact: DiscoverContact;
  onActionPress: () => void;
}

export function ContactCard({ contact, onActionPress }: ContactCardProps) {
  const colors = useThemeColors();

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surfaceContainerLow },
      ]}
    >
      <Avatar uri={contact.avatar} name={contact.name} size={48} />

      <View style={styles.info}>
        <View style={styles.titleRow}>
          <Text
            style={[styles.name, { color: colors.onSurface }]}
            numberOfLines={1}
          >
            {contact.name}
          </Text>
          <Text
            style={[styles.username, { color: colors.secondary }]}
            numberOfLines={1}
          >
            {contact.username}
          </Text>
        </View>
        <Text
          style={[styles.bio, { color: colors.onSurfaceVariant }]}
          numberOfLines={1}
        >
          {contact.bio}
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={onActionPress}
        style={({ pressed }) => [
          styles.actionBtn,
          {
            backgroundColor: contact.added
              ? colors.secondaryFixed
              : colors.primaryContainer,
          },
          pressed && { transform: [{ scale: 0.95 }] },
        ]}
      >
        <Text
          style={[
            styles.actionLabel,
            {
              color: contact.added
                ? colors.onSecondaryFixed
                : colors.onPrimary,
            },
          ]}
        >
          {contact.added ? "Message" : "Add"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: Radii.xl,
  },
  info: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
  },
  name: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 15,
    lineHeight: 20,
    flexShrink: 1,
  },
  username: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    lineHeight: 16,
  },
  bio: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    lineHeight: 16,
  },
  actionBtn: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: Radii.full,
  },
  actionLabel: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.25,
  },
});
