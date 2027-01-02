import React from "react";
import { Image, StyleSheet, View, ViewStyle } from "react-native";
import { inkShadow } from "../constants/theme";
import { useAppStore, useThemeColors } from "../store/useAppStore";

const LOGO_LIGHT = require("../assets/images/krypt-logo-light.png");
const LOGO_DARK = require("../assets/images/krypt-logo-dark.png");

interface KryptLogoProps {
  size?: number;
  inked?: boolean;
  variant?: "auto" | "light" | "dark";
  style?: ViewStyle;
}

export function KryptLogo({
  size = 38,
  inked = false,
  variant = "auto",
  style,
}: KryptLogoProps) {
  const colors = useThemeColors();
  const appearance = useAppStore((s) => s.settings.appearance);
  const useDarkLogo =
    variant === "dark" || (variant === "auto" && appearance === "dark");

  const radius = Math.round(size * 0.28);

  return (
    <View
      style={[
        styles.frame,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: useDarkLogo ? colors.logoDarkBg : colors.background,
        },
        inked && inkShadow("sm", colors.ink),
        style,
      ]}
    >
      <Image
        source={useDarkLogo ? LOGO_DARK : LOGO_LIGHT}
        resizeMode="cover"
        accessibilityLabel="KRYPT logo"
        style={{
          width: size,
          height: size,
          transform: [{ scale: 1.18 }],
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
});
