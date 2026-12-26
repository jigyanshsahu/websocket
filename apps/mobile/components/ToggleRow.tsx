import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { FontFamilies } from "../constants/theme";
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
      style={({ pressed }) => [
        styles.row,
        showDivider && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.outlineVariant + "60",
        },
        pressed && { backgroundColor: colors.primaryFixed + "55" },
      ]}
    >
      <View style={styles.textCol}>
        <View style={styles.titleLine}>
          <Text style={[styles.title, { color: colors.onSurface }]}>
            {title}
          </Text>
          {badge ? (
            <View
              style={[
                styles.verifiedPill,
                { backgroundColor: colors.secondaryContainer },
              ]}
            >
              <MaterialIcons
                name="verified-user"
                size={12}
                color={colors.onSecondaryContainer}
              />
              <Text
                style={[
                  styles.verifiedText,
                  { color: colors.onSecondaryContainer },
                ]}
              >
                {badge}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.subtitle, { color: colors.onSurfaceVariant }]}>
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
      style={[
        styles.row,
        showDivider && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.outlineVariant + "60",
        },
      ]}
    >
      <View style={styles.textCol}>
        <Text style={[styles.title, { color: colors.onSurface }]}>{title}</Text>
        <Text style={[styles.subtitle, { color: colors.onSurfaceVariant }]}>
          {subtitle}
        </Text>
      </View>

      <View
        style={[
          styles.track,
          {
            backgroundColor: value
              ? colors.primaryContainer
              : colors.surfaceContainer,
          },
        ]}
      >
        <View
          style={[
            styles.knob,
            {
              backgroundColor: colors.surfaceContainerLowest,
              transform: [{ translateX: value ? 20 : 2 }],
            },
          ]}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 15,
    gap: 12,
  },
  textCol: {
    flex: 1,
    gap: 3,
  },
  titleLine: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  title: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 15,
    lineHeight: 20,
  },
  subtitle: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    lineHeight: 16,
  },
  verifiedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  verifiedText: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
  },
  track: {
    width: 48,
    height: 28,
    borderRadius: 14,
    justifyContent: "center",
  },
  knob: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
});
