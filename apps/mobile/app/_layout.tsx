import React, { useEffect } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { Href, usePathname, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppStack } from "../components/AppStack";
import { CallOverlay } from "../components/CallOverlay";
import { CookieBanner } from "../components/CookieBanner";
import { KryptLogo } from "../components/KryptLogo";
import { useAppFonts } from "../hooks/useAppFonts";
import { useAppStore, useThemeColors } from "../store/useAppStore";

export default function RootLayout() {
  const { loaded } = useAppFonts();
  const router = useRouter();
  const segments = useSegments();
  const pathname = usePathname();
  const colors = useThemeColors();
  const appearance = useAppStore((s) => s.settings.appearance);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const authHydrated = useAppStore((s) => s.authHydrated);
  const hydrateFromCookies = useAppStore((s) => s.hydrateFromCookies);
  const hydrateAuthSession = useAppStore((s) => s.hydrateAuthSession);
  const pendingNotificationChatId = useAppStore(
    (s) => s.pendingNotificationChatId
  );
  const clearPendingNotificationChatId = useAppStore(
    (s) => s.clearPendingNotificationChatId
  );
  const pendingConnectUsername = useAppStore((s) => s.pendingConnectUsername);
  const setPendingConnectUsername = useAppStore(
    (s) => s.setPendingConnectUsername
  );
  const postAuthRedirect = useAppStore((s) => s.postAuthRedirect);
  const setPostAuthRedirect = useAppStore((s) => s.setPostAuthRedirect);

  useEffect(() => {
    hydrateFromCookies();
    void hydrateAuthSession();
    if (Platform.OS === "web" && typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        const connectParam = url.searchParams.get("connect");
        if (connectParam && connectParam.trim()) {
          const clean = connectParam.trim().replace(/^@+/, "").toLowerCase();
          if (clean) {
            setPendingConnectUsername(clean);
          }
          url.searchParams.delete("connect");
          window.history.replaceState({}, "", url.pathname + url.search + url.hash);
        }
      } catch {
        // Ignore malformed URL
      }
    }
  }, [hydrateFromCookies, hydrateAuthSession, setPendingConnectUsername]);

  useEffect(() => {
    if (!loaded || !authHydrated || !pendingNotificationChatId) return;
    const target = pendingNotificationChatId;
    clearPendingNotificationChatId();
    router.push(`/chat/${target}`);
  }, [
    loaded,
    authHydrated,
    pendingNotificationChatId,
    clearPendingNotificationChatId,
    router,
  ]);

  useEffect(() => {
    if (!loaded || !authHydrated) return;

    const firstSegment = segments[0] as string | undefined;
    const isProtectedRoute =
      firstSegment === "(tabs)" ||
      firstSegment === "chat" ||
      firstSegment === "settings";
    const isLandingRoute = !firstSegment || firstSegment === "index";
    const inAuthGroup = firstSegment === "(auth)";

    if (!isAuthenticated) {
      if (isProtectedRoute) {
        if (pathname && pathname !== "/" && !postAuthRedirect) {
          setPostAuthRedirect(pathname);
        }
        router.replace("/(auth)/login");
      }
      return;
    }

    if (isLandingRoute || inAuthGroup) {
      if (pendingConnectUsername) {
        router.replace("/(tabs)/discover");
      } else if (postAuthRedirect) {
        const target = postAuthRedirect;
        setPostAuthRedirect(null);
        router.replace(target as Href);
      } else {
        router.replace("/(tabs)");
      }
      return;
    }

    if (pendingConnectUsername && firstSegment === "(tabs)") {
      router.replace("/(tabs)/discover");
    }
  }, [
    loaded,
    authHydrated,
    isAuthenticated,
    pendingConnectUsername,
    postAuthRedirect,
    setPostAuthRedirect,
    pathname,
    segments,
    router,
  ]);

  if (!loaded || !authHydrated) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          gap: 18,
          backgroundColor: colors.background,
        }}
      >
        <KryptLogo size={68} inked />
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style={appearance === "dark" ? "light" : "dark"} />
      <AppStack />
      <CallOverlay />
      <CookieBanner />
    </SafeAreaProvider>
  );
}
