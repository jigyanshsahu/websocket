import React from "react";
import { Pressable, StyleProp, Text, View, ViewStyle } from "react-native";
import { webBlur } from "../constants/theme";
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
        className="flex-1 p-[18px] rounded-3xl gap-3 justify-between"
        style={[
          { backgroundColor: colors.surfaceContainerLowest + "EA" },
          webBlur(10),
          style,
        ]}
      >
        <View className="flex-row items-center gap-3">
          <Avatar
            uri={contact.avatar}
            name={contact.name}
            size={48}
            online={contact.online}
          />
          <View className="flex-1 min-w-0 gap-[3px]">
            <Text
              className="font-sans-bold text-[15px] leading-5 shrink"
              style={{ color: colors.onSurface }}
              numberOfLines={1}
            >
              {contact.name}
            </Text>
            <Text
              className="font-sans text-xs leading-4"
              style={{ color: colors.secondary }}
              numberOfLines={1}
            >
              @{contact.username.replace(/^@/, "")}
            </Text>
          </View>
        </View>

        <Text
          className="font-sans text-[13px] leading-[18px] min-h-[36px]"
          style={{ color: colors.onSurfaceVariant }}
          numberOfLines={2}
        >
          {contact.bio || "Available on KRYPT"}
        </Text>

        <View className="flex-row items-center justify-between gap-2 pt-1">
          <View
            className="px-2.5 py-[5px] rounded-full"
            style={{
              backgroundColor:
                status === "connected"
                  ? colors.secondaryFixed
                  : colors.primaryFixed,
            }}
          >
            <Text
              className="font-heading text-[11px]"
              style={{
                color:
                  status === "connected"
                    ? colors.onSecondaryFixed
                    : colors.onPrimaryFixedVariant,
              }}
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

          <View className="flex-row items-center gap-1.5">
            {status === "incoming_pending" && onDeclinePress ? (
              <Pressable
                accessibilityRole="button"
                onPress={onDeclinePress}
                className="px-3.5 py-[7px] rounded-full"
                style={({ pressed }) => [
                  { backgroundColor: colors.tertiaryFixed },
                  pressed && { transform: [{ scale: 0.95 }] },
                ]}
              >
                <Text
                  className="font-heading text-xs leading-4 tracking-[0.25px]"
                  style={{ color: colors.onTertiaryFixed }}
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
              className="px-3.5 py-[7px] rounded-full"
              style={({ pressed }) => [
                { backgroundColor: actionBg },
                pressed && { transform: [{ scale: 0.95 }] },
              ]}
            >
              <Text
                className="font-heading text-xs leading-4 tracking-[0.25px]"
                style={{ color: actionFg }}
              >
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
      className="flex-row items-center gap-3.5 p-4 rounded-2xl"
      style={[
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

      <View className="flex-1 min-w-0 gap-[3px]">
        <View className="flex-row items-baseline gap-2">
          <Text
            className="font-sans-bold text-[15px] leading-5 shrink"
            style={{ color: colors.onSurface }}
            numberOfLines={1}
          >
            {contact.name}
          </Text>
          <Text
            className="font-sans text-xs leading-4"
            style={{ color: colors.secondary }}
            numberOfLines={1}
          >
            {contact.username}
          </Text>
        </View>
        <Text
          className="font-sans text-xs leading-4"
          style={{ color: colors.onSurfaceVariant }}
          numberOfLines={1}
        >
          {contact.bio}
        </Text>
      </View>

      <View className="flex-row items-center gap-1.5">
        {status === "incoming_pending" && onDeclinePress ? (
          <Pressable
            accessibilityRole="button"
            onPress={onDeclinePress}
            className="px-3.5 py-[7px] rounded-full"
            style={({ pressed }) => [
              { backgroundColor: colors.tertiaryFixed },
              pressed && { transform: [{ scale: 0.95 }] },
            ]}
          >
            <Text
              className="font-heading text-xs leading-4 tracking-[0.25px]"
              style={{ color: colors.onTertiaryFixed }}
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
          className="px-3.5 py-[7px] rounded-full"
          style={({ pressed }) => [
            { backgroundColor: actionBg },
            pressed && { transform: [{ scale: 0.95 }] },
          ]}
        >
          <Text
            className="font-heading text-xs leading-4 tracking-[0.25px]"
            style={{ color: actionFg }}
          >
            {actionLabel}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
