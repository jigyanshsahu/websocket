import React from "react";
import { StyleSheet, View } from "react-native";
import { Redirect, Tabs, useSegments } from "expo-router";
import { BottomTabBar } from "../../components/BottomTabBar";
import { DesktopNavKey, DesktopSidebar } from "../../components/DesktopSidebar";
import { useResponsiveLayout } from "../../hooks/useResponsiveLayout";
import { useAppStore, useThemeColors } from "../../store/useAppStore";

export default function TabsLayout() {
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const authHydrated = useAppStore((s) => s.authHydrated);
  const { isDesktop } = useResponsiveLayout();
  const colors = useThemeColors();
  const segments = useSegments();

  if (authHydrated && !isAuthenticated) {
    return <Redirect href="/" />;
  }

  const activeSegment = segments[1] as string | undefined;
  const activeRoute: DesktopNavKey =
    activeSegment === "discover"
      ? "discover"
      : activeSegment === "profile"
      ? "profile"
      : "index";

  return (
    <View
      style={[
        styles.shell,
        isDesktop && styles.desktopShell,
        { backgroundColor: colors.surface },
      ]}
    >
      {isDesktop ? <DesktopSidebar activeRoute={activeRoute} /> : null}
      <View style={styles.content}>
        <Tabs
          screenOptions={{
            headerShown: false,
            animation: isDesktop ? "none" : "shift",
          }}
          tabBar={isDesktop ? () => null : (props) => <BottomTabBar {...props} />}
        >
          <Tabs.Screen name="index" options={{ title: "Chats" }} />
          <Tabs.Screen name="discover" options={{ title: "Discover" }} />
          <Tabs.Screen name="profile" options={{ title: "Profile" }} />
        </Tabs>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
  },
  desktopShell: {
    flexDirection: "row",
  },
  content: {
    flex: 1,
    minWidth: 0,
  },
});
