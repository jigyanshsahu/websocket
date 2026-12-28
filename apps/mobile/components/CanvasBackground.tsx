import React from "react";
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import { useAppStore, useThemeColors } from "../store/useAppStore";

interface CanvasBackgroundProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: "surface" | "background" | "low";
  dotted?: boolean;
}

/**
 * Renders the InkPop dotted comic canvas on web and solid themed surface on native.
 */
export function CanvasBackground({
  children,
  style,
  tone = "surface",
  dotted = true,
}: CanvasBackgroundProps) {
  const colors = useThemeColors();
  const appearance = useAppStore((s) => s.settings.appearance);

  const bg =
    tone === "background"
      ? colors.background
      : tone === "low"
      ? colors.surfaceContainerLow
      : colors.surface;

  const dotStyle =
    Platform.OS === "web" && dotted
      ? ({
          backgroundImage:
            appearance === "dark"
              ? "radial-gradient(rgba(210, 187, 255, 0.11) 1.5px, transparent 1.5px)"
              : "radial-gradient(rgba(124, 58, 237, 0.12) 1.5px, transparent 1.5px)",
          backgroundSize: "20px 20px",
        } as unknown as ViewStyle)
      : undefined;

  return (
    <View style={[styles.base, { backgroundColor: bg }, dotStyle, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    flex: 1,
  },
});
