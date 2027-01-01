import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";
import { InkGradients, inkShadow, webGradient } from "../constants/theme";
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

  const sizeClass =
    size === "sm"
      ? "px-4 py-2"
      : size === "md"
      ? "px-5 py-3"
      : "px-6 py-[15px]";

  const textSizeClass =
    size === "sm" ? "text-[12px]" : size === "md" ? "text-[14px]" : "text-[15px]";

  const isDisabled = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={isDisabled}
      onPress={onPress}
      className={`rounded-full items-center justify-center ${sizeClass} ${
        fullWidth ? "self-stretch" : "self-auto"
      } ${isDisabled ? "opacity-65" : "opacity-100"}`}
      style={({ pressed }) => [
        { backgroundColor: bgMap[variant] },
        gradStyle,
        inked && inkShadow("sm", colors.ink),
        pressed &&
          !isDisabled && {
            transform: [{ translateX: 2 }, { translateY: 2 }],
            opacity: 0.94,
          },
        style,
      ]}
    >
      <View className="flex-row items-center justify-center gap-2">
        {loading ? (
          <ActivityIndicator size="small" color={fgMap[variant]} />
        ) : (
          leftIcon
        )}
        <Text
          className={`font-heading tracking-[0.2px] ${textSizeClass}`}
          style={[{ color: fgMap[variant] }, textStyle]}
        >
          {label}
        </Text>
        {!loading ? rightIcon : null}
      </View>
    </Pressable>
  );
}
