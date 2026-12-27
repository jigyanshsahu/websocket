import React from "react";
import { Redirect, Stack } from "expo-router";
import { useAppStore } from "../../store/useAppStore";

export default function AuthLayout() {
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const authHydrated = useAppStore((s) => s.authHydrated);
  const hasRegistrationToken = useAppStore((s) => Boolean(s.registrationToken));

  if (authHydrated && isAuthenticated) {
    return <Redirect href="/(tabs)" />;
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="register-step-1" />
      <Stack.Protected
        guard={hasRegistrationToken}
        redirectTo="/(auth)/register-step-1"
      >
        <Stack.Screen name="register-step-2" />
      </Stack.Protected>
    </Stack>
  );
}
