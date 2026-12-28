import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
// Structural props matching Expo Router's Tabs `tabBar` callback arguments
import { FontFamilies, InkGradients, Radii, webBlur, webGradient } from "../constants/theme";
import { useAppStore, useThemeColors } from "../store/useAppStore";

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
    routes: ReadonlyArray<{ key: string; name: string; params?: object }>;
  };
  navigation?: {
    emit: (options: {
      type: "tabPress";
      target?: string;
      canPreventDefault: true;
    }) => { defaultPrevented: boolean };
    navigate: (name: string, params?: object) => void;
  };
  emitter?: {
    emit: (options: {
      type: "tabPress";
      target?: string;
      canPreventDefault: true;
    }) => { defaultPrevented: boolean };
  };
  navigateToTab?: (routeKey: string) => void;
}

export function BottomTabBar({
  state,
  navigation,
  emitter,
  navigateToTab,
}: BottomTabBarProps) {
  const colors = useThemeColors();
  const appearance = useAppStore((s) => s.settings.appearance);
  const grads = appearance === "dark" ? InkGradients.dark : InkGradients.light;
  const insets = useSafeAreaInsets();
  const totalUnread = useAppStore((s) =>
    s.conversations.reduce(
      (sum, c) => sum + (c.unread ? Math.max(1, c.unreadCount ?? 1) : 0),
      0
    )
  );
  const pendingIncomingCount = useAppStore(
    (s) => s.pendingConnections.incoming.length
  );

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surfaceContainerLow + "D8",
          paddingBottom: Math.max(insets.bottom, 10),
          borderTopColor: colors.outlineVariant + "40",
        },
        webBlur(14),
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
          const event = navigation
            ? navigation.emit({
                type: "tabPress",
                target: route.key,
                canPreventDefault: true,
              })
            : emitter?.emit({
                type: "tabPress",
                target: route.key,
                canPreventDefault: true,
              });
          if (!isFocused && !event?.defaultPrevented) {
            if (navigation) {
              navigation.navigate(route.name, route.params);
            } else {
              navigateToTab?.(route.key);
            }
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
              isFocused &&
                cfg.activeVariant === "primary" &&
                webGradient(grads.primaryAction),
              pressed && { transform: [{ scale: 0.95 }] },
            ]}
          >
            <View style={styles.iconWrap}>
              <MaterialIcons
                name={cfg.icon}
                size={21}
                color={isFocused ? activeFg : colors.onSurfaceVariant}
              />
              {route.name === "index" && totalUnread > 0 ? (
                <View
                  style={[
                    styles.tabBadge,
                    { backgroundColor: colors.secondaryContainer },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabBadgeText,
                      { color: colors.onSecondaryContainer },
                    ]}
                  >
                    {totalUnread > 99 ? "99+" : totalUnread}
                  </Text>
                </View>
              ) : null}
              {route.name === "discover" && pendingIncomingCount > 0 ? (
                <View
                  style={[
                    styles.tabBadge,
                    { backgroundColor: colors.tertiaryContainer },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabBadgeText,
                      { color: colors.onTertiaryContainer },
                    ]}
                  >
                    {pendingIncomingCount > 99 ? "99+" : pendingIncomingCount}
                  </Text>
                </View>
              ) : null}
            </View>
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
  iconWrap: {
    position: "relative",
  },
  tabBadge: {
    position: "absolute",
    top: -4,
    right: -12,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  tabBadgeText: {
    fontFamily: FontFamilies.heading,
    fontSize: 9,
    lineHeight: 11,
  },
  label: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.2,
  },
});
