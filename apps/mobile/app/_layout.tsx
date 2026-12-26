import React, { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { CookieBanner } from "../components/CookieBanner";
import { useAppFonts } from "../hooks/useAppFonts";
import { useAppStore, useThemeColors } from "../store/useAppStore";

export default function RootLayout() {
  const { loaded } = useAppFonts();
  const colors = useThemeColors();
  const appearance = useAppStore((s) => s.settings.appearance);
  const hydrateFromCookies = useAppStore((s) => s.hydrateFromCookies);
  const hydrateAuthSession = useAppStore((s) => s.hydrateAuthSession);

  useEffect(() => {
    hydrateFromCookies();
    void hydrateAuthSession();
  }, [hydrateFromCookies, hydrateAuthSession]);

  if (!loaded) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.background,
        }}
      >
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style={appearance === "dark" ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: "slide_from_right",
        }}
      />
      <CookieBanner />
    </SafeAreaProvider>
  );
}
