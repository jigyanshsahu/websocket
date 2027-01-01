import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useThemeColors } from "../store/useAppStore";

interface SettingsRowProps {
  title: string;
  subtitle: string;
  chevronColor?: string;
  badge?: string;
  onPress?: () => void;
  showDivider?: boolean;
}

export function SettingsActionRow({
  title,
  subtitle,
  chevronColor,
  badge,
  onPress,
  showDivider = true,
}: SettingsRowProps) {
  const colors = useThemeColors();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="flex-row items-center justify-between px-4 py-[15px] gap-3"
      style={({ pressed }) => [
        showDivider && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.outlineVariant + "60",
        },
        pressed && { backgroundColor: colors.primaryFixed + "55" },
      ]}
    >
      <View className="flex-1 gap-[3px]">
        <View className="flex-row items-center flex-wrap gap-2">
          <Text
            className="font-sans-bold text-[15px] leading-5"
            style={{ color: colors.onSurface }}
          >
            {title}
          </Text>
          {badge ? (
            <View
              className="flex-row items-center gap-1 px-2 py-0.5 rounded-full"
              style={{ backgroundColor: colors.secondaryContainer }}
            >
              <MaterialIcons
                name="verified-user"
                size={12}
                color={colors.onSecondaryContainer}
              />
              <Text
                className="font-heading text-[11px] leading-[14px]"
                style={{ color: colors.onSecondaryContainer }}
              >
                {badge}
              </Text>
            </View>
          ) : null}
        </View>
        <Text
          className="font-sans text-xs leading-4"
          style={{ color: colors.onSurfaceVariant }}
        >
          {subtitle}
        </Text>
      </View>

      <MaterialIcons
        name="chevron-right"
        size={22}
        color={chevronColor ?? colors.primary}
      />
    </Pressable>
  );
}

interface ToggleRowProps {
  title: string;
  subtitle: string;
  value: boolean;
  onToggle: () => void;
  showDivider?: boolean;
}

export function ToggleRow({
  title,
  subtitle,
  value,
  onToggle,
  showDivider = false,
}: ToggleRowProps) {
  const colors = useThemeColors();

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      onPress={onToggle}
      className="flex-row items-center justify-between px-4 py-[15px] gap-3"
      style={
        showDivider
          ? {
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: colors.outlineVariant + "60",
            }
          : undefined
      }
    >
      <View className="flex-1 gap-[3px]">
        <Text
          className="font-sans-bold text-[15px] leading-5"
          style={{ color: colors.onSurface }}
        >
          {title}
        </Text>
        <Text
          className="font-sans text-xs leading-4"
          style={{ color: colors.onSurfaceVariant }}
        >
          {subtitle}
        </Text>
      </View>

      <View
        className="w-12 h-7 rounded-[14px] justify-center"
        style={{
          backgroundColor: value
            ? colors.primaryContainer
            : colors.surfaceContainer,
        }}
      >
        <View
          className="w-[22px] h-[22px] rounded-[11px]"
          style={{
            backgroundColor: colors.surfaceContainerLowest,
            transform: [{ translateX: value ? 20 : 2 }],
          }}
        />
      </View>
    </Pressable>
  );
}
