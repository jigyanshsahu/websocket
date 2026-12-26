import React from "react";
import { StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import { FontFamilies, inkShadow, Radii } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";

interface InkBadgeProps {
  label: string;
  tone?: "primaryFixed" | "secondaryFixed" | "secondaryContainer" | "tertiaryFixed" | "tertiaryContainer" | "surface";
  inked?: boolean;
  rotateDeg?: number;
  icon?: React.ReactNode;
  uppercase?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function InkBadge({
  label,
  tone = "secondaryFixed",
  inked = false,
  rotateDeg = 0,
  icon,
  uppercase = true,
  style,
}: InkBadgeProps) {
  const colors = useThemeColors();

  const bgMap = {
    primaryFixed: colors.primaryFixed,
    secondaryFixed: colors.secondaryFixed,
    secondaryContainer: colors.secondaryContainer,
    tertiaryFixed: colors.tertiaryFixed,
    tertiaryContainer: colors.tertiaryContainer,
    surface: colors.surfaceContainerLowest,
  };

  const fgMap = {
    primaryFixed: colors.onPrimaryFixed,
    secondaryFixed: colors.onSecondaryFixed,
    secondaryContainer: colors.onSecondaryContainer,
    tertiaryFixed: colors.onTertiaryFixed,
    tertiaryContainer: colors.onTertiary,
    surface: colors.onSurface,
  };

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: bgMap[tone] },
        inked && inkShadow("sm", colors.ink),
        rotateDeg !== 0 && { transform: [{ rotate: `${rotateDeg}deg` }] },
        style,
      ]}
    >
      {icon}
      <Text
        style={[
          styles.text,
          { color: fgMap[tone] },
          uppercase && styles.uppercase,
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    borderRadius: Radii.full,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  text: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.4,
  },
  uppercase: {
    textTransform: "uppercase",
  },
});
