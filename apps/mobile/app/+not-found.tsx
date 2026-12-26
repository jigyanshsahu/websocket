import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { InkBadge } from "../components/InkBadge";
import { InkButton } from "../components/InkButton";
import { FontFamilies, inkShadow, Radii } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";

export default function NotFoundScreen() {
  const router = useRouter();
  const colors = useThemeColors();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={styles.container}>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surfaceContainerLow },
            inkShadow("md", colors.ink),
          ]}
        >
          <InkBadge label="404 — LOST PAGE" tone="tertiaryFixed" inked />
          <View
            style={[
              styles.iconCircle,
              { backgroundColor: colors.primaryFixed },
              inkShadow("sm", colors.ink),
            ]}
          >
            <MaterialIcons
              name="explore-off"
              size={32}
              color={colors.onPrimaryFixed}
            />
          </View>
          <Text style={[styles.title, { color: colors.onSurface }]}>
            Thread not found.
          </Text>
          <Text style={[styles.sub, { color: colors.onSurfaceVariant }]}>
            This page doesn’t exist in your KRYPT workspace yet.
          </Text>
          <InkButton
            label="Back to Conversations →"
            onPress={() => router.replace("/(tabs)")}
            fullWidth
            inked
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 380,
    borderRadius: Radii.xxl,
    padding: 24,
    alignItems: "center",
    gap: 16,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontFamily: FontFamilies.display,
    fontSize: 28,
    lineHeight: 34,
    textAlign: "center",
  },
  sub: {
    fontFamily: FontFamilies.body,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
});
