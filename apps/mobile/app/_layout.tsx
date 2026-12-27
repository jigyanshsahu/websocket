import React, { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppStack } from "../components/AppStack";
import { CookieBanner } from "../components/CookieBanner";
import { KryptLogo } from "../components/KryptLogo";
import { useAppFonts } from "../hooks/useAppFonts";
import { useAppStore, useThemeColors } from "../store/useAppStore";

export default function RootLayout() {
  const { loaded } = useAppFonts();
  const router = useRouter();
  const segments = useSegments();
  const colors = useThemeColors();
  const appearance = useAppStore((s) => s.settings.appearance);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const authHydrated = useAppStore((s) => s.authHydrated);
  const hydrateFromCookies = useAppStore((s) => s.hydrateFromCookies);
  const hydrateAuthSession = useAppStore((s) => s.hydrateAuthSession);

  useEffect(() => {
    hydrateFromCookies();
    void hydrateAuthSession();
  }, [hydrateFromCookies, hydrateAuthSession]);

  useEffect(() => {
    if (!loaded || !authHydrated) return;

    const firstSegment = segments[0] as string | undefined;
    const isLandingRoute = !firstSegment || firstSegment === "index";
    const inAuthGroup = firstSegment === "(auth)";

    if (isAuthenticated && (isLandingRoute || inAuthGroup)) {
      router.replace("/(tabs)");
    }
  }, [loaded, authHydrated, isAuthenticated, segments, router]);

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
      <CookieBanner />
    </SafeAreaProvider>
  );
}
