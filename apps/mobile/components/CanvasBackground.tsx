import React from "react";
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import { InkGradients } from "../constants/theme";
import { useAppStore, useThemeColors } from "../store/useAppStore";

interface CanvasBackgroundProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: "surface" | "background" | "low";
  variant?: "ambient" | "mesh";
  dotted?: boolean;
}

/**
 * Renders the Stitch InkPop purple-to-rose mesh gradient theme across web and native.
 */
export function CanvasBackground({
  children,
  style,
  tone = "surface",
  variant = "ambient",
  dotted = true,
}: CanvasBackgroundProps) {
  const colors = useThemeColors();
  const appearance = useAppStore((s) => s.settings.appearance);
  const grads = appearance === "dark" ? InkGradients.dark : InkGradients.light;

  const bg =
    tone === "background"
      ? colors.background
      : tone === "low"
      ? colors.surfaceContainerLow
      : colors.surface;

  const webBgStyle =
    Platform.OS === "web"
      ? variant === "mesh"
        ? ({
            backgroundImage: grads.mesh,
            backgroundAttachment: "fixed",
          } as unknown as ViewStyle)
        : ({
            backgroundImage: dotted
              ? grads.ambient
              : grads.mesh,
            backgroundSize: dotted
              ? "20px 20px, 100% 100%, 100% 100%, 100% 100%, 100% 100%"
              : "100% 100%",
            backgroundAttachment: "fixed",
          } as unknown as ViewStyle)
      : undefined;

  return (
    <View style={[styles.base, { backgroundColor: bg }, webBgStyle, style]}>
      {Platform.OS !== "web" ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <View
            style={[
              styles.nativeOrbTopLeft,
              {
                backgroundColor: colors.primaryContainer,
                opacity: variant === "mesh" ? 0.18 : 0.1,
              },
            ]}
          />
          <View
            style={[
              styles.nativeOrbBottomRight,
              {
                backgroundColor: colors.secondaryContainer,
                opacity: variant === "mesh" ? 0.16 : 0.09,
              },
            ]}
          />
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    flex: 1,
    overflow: "hidden",
  },
  nativeOrbTopLeft: {
    position: "absolute",
    top: -110,
    left: -110,
    width: 320,
    height: 320,
    borderRadius: 160,
  },
  nativeOrbBottomRight: {
    position: "absolute",
    bottom: -120,
    right: -100,
    width: 340,
    height: 340,
    borderRadius: 170,
  },
});
