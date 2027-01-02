import React from "react";
import { StyleProp, Text, View, ViewStyle } from "react-native";
import { inkShadow } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";

interface InkBadgeProps {
  label: string;
  tone?:
    | "primaryFixed"
    | "secondaryFixed"
    | "secondaryContainer"
    | "tertiaryFixed"
    | "tertiaryContainer"
    | "surface";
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
  uppercase = false,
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
      className="flex-row items-center self-start gap-[5px] rounded-full px-3 py-[5px]"
      style={[
        { backgroundColor: bgMap[tone] },
        inked && inkShadow("sm", colors.ink),
        rotateDeg !== 0 && { transform: [{ rotate: `${rotateDeg}deg` }] },
        style,
      ]}
    >
      {icon}
      <Text
        className="font-heading text-[11px] leading-[14px]"
        style={[
          { color: fgMap[tone] },
          uppercase ? { textTransform: "uppercase" } : undefined,
        ]}
      >
        {label}
      </Text>
    </View>
  );
}
