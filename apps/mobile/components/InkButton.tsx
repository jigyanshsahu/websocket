import React from "react";
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";
import { FontFamilies, inkShadow, Radii } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";

interface InkButtonProps {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "surface" | "softPink" | "softPurple";
  inked?: boolean;
  fullWidth?: boolean;
  size?: "sm" | "md" | "lg";
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
}

export function InkButton({
  label,
  onPress,
  variant = "primary",
  inked = true,
  fullWidth = false,
  size = "lg",
  leftIcon,
  rightIcon,
  style,
  textStyle,
  accessibilityLabel,
}: InkButtonProps) {
  const colors = useThemeColors();

  const bgMap = {
    primary: colors.primaryContainer,
    secondary: colors.secondaryContainer,
    surface: colors.surfaceContainerLowest,
    softPink: colors.secondaryFixed,
    softPurple: colors.primaryFixed,
  };

  const fgMap = {
    primary: colors.onPrimary,
    secondary: colors.onSecondaryContainer,
    surface: colors.onSurface,
    softPink: colors.onSecondaryFixed,
    softPurple: colors.onPrimaryFixed,
  };

  const paddingVertical = size === "sm" ? 8 : size === "md" ? 12 : 15;
  const paddingHorizontal = size === "sm" ? 16 : size === "md" ? 20 : 24;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: bgMap[variant],
          paddingVertical,
          paddingHorizontal,
          alignSelf: fullWidth ? "stretch" : "auto",
        },
        inked && inkShadow("sm", colors.ink),
        pressed && styles.pressed,
        style,
      ]}
    >
      <View style={styles.inner}>
        {leftIcon}
        <Text
          style={[
            styles.label,
            {
              color: fgMap[variant],
              fontSize: size === "sm" ? 12 : size === "md" ? 14 : 15,
            },
            textStyle,
          ]}
        >
          {label}
        </Text>
        {rightIcon}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: Radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  inner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  label: {
    fontFamily: FontFamilies.heading,
    letterSpacing: 0.2,
  },
  pressed: {
    transform: [{ translateX: 2 }, { translateY: 2 }],
    opacity: 0.94,
  },
});
