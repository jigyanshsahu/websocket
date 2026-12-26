import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FontFamilies, inkShadow, Radii } from "../constants/theme";
import { useAppStore, useThemeColors } from "../store/useAppStore";

export function CookieBanner() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const consent = useAppStore((s) => s.cookieConsent);
  const setCookieConsent = useAppStore((s) => s.setCookieConsent);

  if (consent !== null) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        { bottom: Math.max(insets.bottom, 12) },
      ]}
    >
      <View
        style={[
          styles.banner,
          { backgroundColor: colors.surfaceContainerLowest },
          inkShadow("md", colors.ink),
        ]}
      >
        <View style={styles.topRow}>
          <View
            style={[
              styles.iconBadge,
              { backgroundColor: colors.secondaryFixed },
            ]}
          >
            <MaterialIcons
              name="cookie"
              size={18}
              color={colors.onSecondaryFixed}
            />
          </View>
          <View style={styles.textBlock}>
            <Text style={[styles.title, { color: colors.onSurface }]}>
              We use cookies
            </Text>
            <Text style={[styles.desc, { color: colors.onSurfaceVariant }]}>
              KRYPT stores your theme, preferences, and local session state in
              cookies.
            </Text>
          </View>
        </View>

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setCookieConsent("essential")}
            style={({ pressed }) => [
              styles.secondaryBtn,
              {
                backgroundColor: colors.surfaceContainerLow,
                borderColor: colors.ink,
              },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Text
              style={[styles.secondaryText, { color: colors.onSurface }]}
            >
              Essential Only
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => setCookieConsent("accepted")}
            style={({ pressed }) => [
              styles.primaryBtn,
              { backgroundColor: colors.primaryContainer },
              inkShadow("sm", colors.ink),
              pressed && { transform: [{ translateX: 1 }, { translateY: 1 }] },
            ]}
          >
            <Text style={[styles.primaryText, { color: colors.onPrimary }]}>
              Accept All
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 16,
    right: 16,
    alignItems: "center",
    zIndex: 100,
  },
  banner: {
    width: "100%",
    maxWidth: 432,
    borderRadius: Radii.xxl,
    padding: 16,
    gap: 12,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  textBlock: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: FontFamilies.heading,
    fontSize: 15,
    lineHeight: 20,
  },
  desc: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    lineHeight: 17,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
  },
  secondaryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.full,
    borderWidth: 1.5,
  },
  secondaryText: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
  },
  primaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: Radii.full,
  },
  primaryText: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
  },
});
