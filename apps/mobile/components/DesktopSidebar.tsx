import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { FontFamilies, InkGradients, Radii, webBlur, webGradient, webNoOutline } from "../constants/theme";
import { useAppStore, useThemeColors } from "../store/useAppStore";
import { Avatar } from "./Avatar";
import { KryptLogo } from "./KryptLogo";

export type DesktopNavKey = "index" | "discover" | "profile" | "settings";

interface DesktopSidebarProps {
  activeRoute: DesktopNavKey;
  onSelectTab?: (route: DesktopNavKey) => void;
}

const PRIMARY_ITEMS: Array<{
  key: DesktopNavKey;
  label: string;
  icon: keyof typeof MaterialIcons.glyphMap;
}> = [
  { key: "index", label: "Chats", icon: "chat-bubble" },
  { key: "discover", label: "Discover", icon: "explore" },
  { key: "profile", label: "Profile", icon: "person" },
];

export function DesktopSidebar({
  activeRoute,
  onSelectTab,
}: DesktopSidebarProps) {
  const colors = useThemeColors();
  const appearance = useAppStore((s) => s.settings.appearance);
  const grads = appearance === "dark" ? InkGradients.dark : InkGradients.light;
  const router = useRouter();
  const profile = useAppStore((s) => s.profile);
  const isOnline = useAppStore((s) => s.isOnline);
  const totalUnread = useAppStore((s) =>
    s.conversations.reduce(
      (sum, c) => sum + (c.unread ? Math.max(1, c.unreadCount ?? 1) : 0),
      0
    )
  );
  const pendingIncomingCount = useAppStore(
    (s) => s.pendingConnections.incoming.length
  );

  const navigateTo = (key: DesktopNavKey) => {
    if (onSelectTab) {
      onSelectTab(key);
      return;
    }
    if (key === "index") router.replace("/(tabs)");
    else if (key === "discover") router.replace("/(tabs)/discover");
    else if (key === "profile") router.replace("/(tabs)/profile");
    else if (key === "settings") router.push("/settings");
  };

  return (
    <View
      style={[
        styles.sidebar,
        {
          backgroundColor: colors.surfaceContainerLow + "CC",
          borderRightColor: colors.outlineVariant + "35",
        },
        webBlur(16),
      ]}
    >
      <View style={styles.topGroup}>
        {/* Brand Row */}
        <View style={styles.brandRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => navigateTo("index")}
            style={({ pressed }) => [
              styles.brandLeft,
              pressed && { opacity: 0.85 },
            ]}
          >
            <KryptLogo size={32} inked />
            <Text style={[styles.brandName, { color: colors.primary }]}>
              KRYPT
            </Text>
          </Pressable>

          <View
            style={[
              styles.statusPill,
              {
                backgroundColor: colors.surfaceContainerLowest,
                borderColor: colors.outlineVariant + "40",
              },
            ]}
          >
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor: isOnline
                    ? colors.secondaryContainer
                    : colors.tertiary,
                },
              ]}
            />
            <Text
              style={[
                styles.statusLabel,
                {
                  color: isOnline
                    ? colors.onSurfaceVariant
                    : colors.tertiary,
                },
              ]}
            >
              {isOnline ? "Online" : "Offline"}
            </Text>
          </View>
        </View>

        {/* User Mini Card */}
        <Pressable
          accessibilityRole="button"
          onPress={() => navigateTo("profile")}
          style={({ pressed }) => [
            styles.userCard,
            { backgroundColor: colors.surfaceContainerLowest },
            pressed && { opacity: 0.9 },
          ]}
        >
          <Avatar
            uri={profile.avatar}
            name={profile.name}
            size={38}
            online={isOnline}
            bgTone={colors.primaryFixed}
          />
          <View style={styles.userInfo}>
            <Text
              style={[styles.userName, { color: colors.onSurface }]}
              numberOfLines={1}
            >
              {profile.name}
            </Text>
            <Text
              style={[styles.userHandle, { color: colors.onSurfaceVariant }]}
              numberOfLines={1}
            >
              @{profile.username}
            </Text>
          </View>
        </Pressable>

        {/* Primary Nav */}
        <View style={styles.navList}>
          {PRIMARY_ITEMS.map((item) => {
            const isActive = activeRoute === item.key;
            const badgeCount =
              item.key === "index"
                ? totalUnread
                : item.key === "discover"
                ? pendingIncomingCount
                : 0;

            return (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                accessibilityState={{ selected: isActive }}
                onPress={() => navigateTo(item.key)}
                style={({ pressed }) => [
                  styles.navItem,
                  isActive && { backgroundColor: colors.primaryFixed },
                  isActive && webGradient(grads.highlightCard),
                  pressed && { transform: [{ translateX: 1 }] },
                ]}
              >
                <View style={styles.navItemLeft}>
                  <MaterialIcons
                    name={item.icon}
                    size={21}
                    color={isActive ? colors.primary : colors.onSurfaceVariant}
                  />
                  <Text
                    style={[
                      styles.navLabel,
                      {
                        color: isActive
                          ? colors.primary
                          : colors.onSurfaceVariant,
                      },
                    ]}
                  >
                    {item.label}
                  </Text>
                </View>

                {badgeCount > 0 ? (
                  <View
                    style={[
                      styles.navBadge,
                      {
                        backgroundColor: isActive
                          ? colors.primary
                          : colors.secondaryContainer,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.navBadgeText,
                        { color: colors.onPrimary },
                      ]}
                    >
                      {badgeCount > 99 ? "99+" : badgeCount}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Bottom Settings Link */}
      <View style={styles.bottomGroup}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: activeRoute === "settings" }}
          onPress={() => navigateTo("settings")}
          style={({ pressed }) => [
            styles.navItem,
            activeRoute === "settings" && {
              backgroundColor: colors.primaryFixed,
            },
            activeRoute === "settings" && webGradient(grads.highlightCard),
            pressed && { transform: [{ translateX: 1 }] },
          ]}
        >
          <View style={styles.navItemLeft}>
            <MaterialIcons
              name="settings"
              size={21}
              color={
                activeRoute === "settings"
                  ? colors.primary
                  : colors.onSurfaceVariant
              }
            />
            <Text
              style={[
                styles.navLabel,
                {
                  color:
                    activeRoute === "settings"
                      ? colors.primary
                      : colors.onSurfaceVariant,
                },
              ]}
            >
              Settings & Privacy
            </Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: {
    width: 256,
    height: "100%",
    paddingHorizontal: 16,
    paddingVertical: 22,
    justifyContent: "space-between",
    borderRightWidth: 1,
  },
  topGroup: {
    gap: 20,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 6,
  },
  brandLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    ...webNoOutline,
  },
  brandName: {
    fontFamily: FontFamilies.display,
    fontSize: 22,
    letterSpacing: -0.5,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.full,
    borderWidth: 1,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusLabel: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
  },
  userCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radii.xl,
    ...webNoOutline,
  },
  userInfo: {
    flex: 1,
    minWidth: 0,
  },
  userName: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 14,
  },
  userHandle: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
  },
  navList: {
    gap: 6,
  },
  navItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: Radii.xl,
    ...webNoOutline,
  },
  navItemLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  navLabel: {
    fontFamily: FontFamilies.heading,
    fontSize: 14,
  },
  navBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  navBadgeText: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
  },
  bottomGroup: {
    paddingTop: 12,
  },
});
