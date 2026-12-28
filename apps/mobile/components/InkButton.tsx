import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";
import { FontFamilies, InkGradients, inkShadow, Radii, webGradient } from "../constants/theme";
import { useAppStore, useThemeColors } from "../store/useAppStore";

interface InkButtonProps {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "surface" | "softPink" | "softPurple";
  inked?: boolean;
  fullWidth?: boolean;
  size?: "sm" | "md" | "lg";
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  loading?: boolean;
  disabled?: boolean;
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
  loading = false,
  disabled = false,
  style,
  textStyle,
  accessibilityLabel,
}: InkButtonProps) {
  const colors = useThemeColors();
  const appearance = useAppStore((s) => s.settings.appearance);
  const grads = appearance === "dark" ? InkGradients.dark : InkGradients.light;

  const gradStyle =
    variant === "primary"
      ? webGradient(grads.primaryAction)
      : variant === "secondary"
      ? webGradient(grads.secondaryAction)
      : undefined;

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

  const isDisabled = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: bgMap[variant],
          paddingVertical,
          paddingHorizontal,
          alignSelf: fullWidth ? "stretch" : "auto",
          opacity: isDisabled ? 0.65 : 1,
        },
        gradStyle,
        inked && inkShadow("sm", colors.ink),
        pressed && !isDisabled && styles.pressed,
        style,
      ]}
    >
      <View style={styles.inner}>
        {loading ? (
          <ActivityIndicator size="small" color={fgMap[variant]} />
        ) : (
          leftIcon
        )}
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
        {!loading ? rightIcon : null}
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
