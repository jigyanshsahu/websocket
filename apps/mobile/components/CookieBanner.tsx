import React from "react";
import { Pressable, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { inkShadow } from "../constants/theme";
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
      className="absolute left-4 right-4 items-center z-[100]"
      style={{ bottom: Math.max(insets.bottom, 12) }}
    >
      <View
        className="w-full max-w-[432px] rounded-3xl p-4 gap-3"
        style={[
          { backgroundColor: colors.surfaceContainerLowest },
          inkShadow("md", colors.ink),
        ]}
      >
        <View className="flex-row items-start gap-3">
          <View
            className="w-9 h-9 rounded-full items-center justify-center"
            style={{ backgroundColor: colors.secondaryFixed }}
          >
            <MaterialIcons
              name="cookie"
              size={18}
              color={colors.onSecondaryFixed}
            />
          </View>
          <View className="flex-1 gap-0.5">
            <Text
              className="font-heading text-[15px] leading-5"
              style={{ color: colors.onSurface }}
            >
              We use cookies
            </Text>
            <Text
              className="font-sans text-xs leading-[17px]"
              style={{ color: colors.onSurfaceVariant }}
            >
              KRYPT stores your theme, preferences, and local session state in
              cookies.
            </Text>
          </View>
        </View>

        <View className="flex-row justify-end gap-2.5">
          <Pressable
            accessibilityRole="button"
            onPress={() => setCookieConsent("essential")}
            className="px-3.5 py-2 rounded-full border-[1.5px]"
            style={({ pressed }) => [
              {
                backgroundColor: colors.surfaceContainerLow,
                borderColor: colors.ink,
              },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Text
              className="font-heading text-xs"
              style={{ color: colors.onSurface }}
            >
              Essential Only
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => setCookieConsent("accepted")}
            className="px-4 py-2 rounded-full"
            style={({ pressed }) => [
              { backgroundColor: colors.primaryContainer },
              inkShadow("sm", colors.ink),
              pressed && { transform: [{ translateX: 1 }, { translateY: 1 }] },
            ]}
          >
            <Text
              className="font-heading text-xs"
              style={{ color: colors.onPrimary }}
            >
              Accept All
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
