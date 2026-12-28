import React from "react";
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import { FontFamilies, Radii, webBlur } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";
import { DiscoverContact } from "../types";
import { Avatar } from "./Avatar";

interface ContactCardProps {
  contact: DiscoverContact;
  onActionPress: () => void;
  onDeclinePress?: () => void;
  gridMode?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function ContactCard({
  contact,
  onActionPress,
  onDeclinePress,
  gridMode = false,
  style,
}: ContactCardProps) {
  const colors = useThemeColors();
  const status =
    contact.connectionStatus ?? (contact.added ? "connected" : "none");

  const actionLabel =
    status === "connected"
      ? "Message"
      : status === "outgoing_pending"
      ? "Requested"
      : status === "incoming_pending"
      ? "Accept"
      : "Add";

  const actionBg =
    status === "connected"
      ? colors.secondaryFixed
      : status === "outgoing_pending"
      ? colors.surfaceContainerHigh
      : status === "incoming_pending"
      ? colors.secondaryContainer
      : colors.primaryContainer;

  const actionFg =
    status === "connected"
      ? colors.onSecondaryFixed
      : status === "outgoing_pending"
      ? colors.onSurfaceVariant
      : status === "incoming_pending"
      ? colors.onSecondaryContainer
      : colors.onPrimary;

  if (gridMode) {
    return (
      <View
        style={[
          styles.gridCard,
          { backgroundColor: colors.surfaceContainerLowest + "EA" },
          webBlur(10),
          style,
        ]}
      >
        <View style={styles.gridTop}>
          <Avatar
            uri={contact.avatar}
            name={contact.name}
            size={48}
            online={contact.online}
          />
          <View style={styles.info}>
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
              @{contact.username.replace(/^@/, "")}
            </Text>
          </View>
        </View>

        <Text
          style={[styles.gridBio, { color: colors.onSurfaceVariant }]}
          numberOfLines={2}
        >
          {contact.bio || "Available on KRYPT"}
        </Text>

        <View style={styles.gridFooter}>
          <View
            style={[
              styles.statusChip,
              {
                backgroundColor:
                  status === "connected"
                    ? colors.secondaryFixed
                    : colors.primaryFixed,
              },
            ]}
          >
            <Text
              style={[
                styles.statusChipText,
                {
                  color:
                    status === "connected"
                      ? colors.onSecondaryFixed
                      : colors.onPrimaryFixedVariant,
                },
              ]}
            >
              {status === "connected"
                ? "Connected"
                : status === "incoming_pending"
                ? "Wants to connect"
                : status === "outgoing_pending"
                ? "Pending"
                : "Suggested"}
            </Text>
          </View>

          <View style={styles.btnGroup}>
            {status === "incoming_pending" && onDeclinePress ? (
              <Pressable
                accessibilityRole="button"
                onPress={onDeclinePress}
                style={({ pressed }) => [
                  styles.actionBtn,
                  { backgroundColor: colors.tertiaryFixed },
                  pressed && { transform: [{ scale: 0.95 }] },
                ]}
              >
                <Text
                  style={[
                    styles.actionLabel,
                    { color: colors.onTertiaryFixed },
                  ]}
                >
                  Decline
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                status === "outgoing_pending"
                  ? `Cancel request to ${contact.name}`
                  : actionLabel
              }
              onPress={onActionPress}
              style={({ pressed }) => [
                styles.actionBtn,
                { backgroundColor: actionBg },
                pressed && { transform: [{ scale: 0.95 }] },
              ]}
            >
              <Text style={[styles.actionLabel, { color: actionFg }]}>
                {actionLabel}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surfaceContainerLow + "DD" },
        webBlur(8),
        style,
      ]}
    >
      <Avatar
        uri={contact.avatar}
        name={contact.name}
        size={48}
        online={contact.online}
      />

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

      <View style={styles.btnGroup}>
        {status === "incoming_pending" && onDeclinePress ? (
          <Pressable
            accessibilityRole="button"
            onPress={onDeclinePress}
            style={({ pressed }) => [
              styles.actionBtn,
              { backgroundColor: colors.tertiaryFixed },
              pressed && { transform: [{ scale: 0.95 }] },
            ]}
          >
            <Text
              style={[styles.actionLabel, { color: colors.onTertiaryFixed }]}
            >
              Decline
            </Text>
          </Pressable>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            status === "outgoing_pending"
              ? `Cancel request to ${contact.name}`
              : actionLabel
          }
          onPress={onActionPress}
          style={({ pressed }) => [
            styles.actionBtn,
            { backgroundColor: actionBg },
            pressed && { transform: [{ scale: 0.95 }] },
          ]}
        >
          <Text style={[styles.actionLabel, { color: actionFg }]}>
            {actionLabel}
          </Text>
        </Pressable>
      </View>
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
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radii.full,
  },
  btnGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  actionLabel: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.25,
  },
  gridCard: {
    flex: 1,
    padding: 18,
    borderRadius: Radii.xxl,
    gap: 12,
    justifyContent: "space-between",
  },
  gridTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  gridBio: {
    fontFamily: FontFamilies.body,
    fontSize: 13,
    lineHeight: 18,
    minHeight: 36,
  },
  gridFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingTop: 4,
  },
  statusChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.full,
  },
  statusChipText: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
  },
});
