import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
// Structural props matching Expo Router's Tabs `tabBar` callback arguments
import { FontFamilies, Radii } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";

const TAB_CONFIG: Record<
  string,
  { label: string; icon: keyof typeof MaterialIcons.glyphMap; activeVariant: "primary" | "secondary" }
> = {
  index: { label: "Chats", icon: "chat-bubble", activeVariant: "primary" },
  discover: { label: "Discover", icon: "person-search", activeVariant: "secondary" },
  profile: { label: "Profile", icon: "person", activeVariant: "secondary" },
};

interface BottomTabBarProps {
  state: {
    index: number;
    routes: ReadonlyArray<{ key: string; name: string }>;
  };
  emitter: {
    emit: (options: {
      type: "tabPress";
      target?: string;
      canPreventDefault: true;
    }) => { defaultPrevented: boolean };
  };
  navigateToTab: (routeKey: string) => void;
}

export function BottomTabBar({
  state,
  emitter,
  navigateToTab,
}: BottomTabBarProps) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surfaceContainerLow,
          paddingBottom: Math.max(insets.bottom, 10),
          borderTopColor: colors.outlineVariant + "40",
        },
      ]}
    >
      {state.routes.map((route, index) => {
        const isFocused = state.index === index;
        const cfg = TAB_CONFIG[route.name] ?? {
          label: route.name,
          icon: "circle" as const,
          activeVariant: "primary" as const,
        };

        const activeBg =
          cfg.activeVariant === "primary"
            ? colors.primary
            : colors.secondaryContainer;
        const activeFg =
          cfg.activeVariant === "primary"
            ? colors.onPrimary
            : colors.onSecondaryContainer;

        const onPress = () => {
          const event = emitter.emit({
            type: "tabPress",
            target: route.key,
            canPreventDefault: true,
          });
          if (!isFocused && !event.defaultPrevented) {
            navigateToTab(route.key);
          }
        };

        return (
          <Pressable
            key={route.key}
            accessibilityRole="button"
            accessibilityState={isFocused ? { selected: true } : {}}
            onPress={onPress}
            style={({ pressed }) => [
              styles.tabItem,
              isFocused && { backgroundColor: activeBg, paddingHorizontal: 22 },
              pressed && { transform: [{ scale: 0.95 }] },
            ]}
          >
            <MaterialIcons
              name={cfg.icon}
              size={21}
              color={isFocused ? activeFg : colors.onSurfaceVariant}
            />
            <Text
              style={[
                styles.label,
                { color: isFocused ? activeFg : colors.onSurfaceVariant },
              ]}
            >
              {cfg.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tabItem: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    paddingVertical: 6,
    borderRadius: Radii.full,
    gap: 2,
  },
  label: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.2,
  },
});
