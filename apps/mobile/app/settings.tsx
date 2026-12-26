import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { InkBadge } from "../components/InkBadge";
import { InkButton } from "../components/InkButton";
import { InkModal } from "../components/InkModal";
import { SettingsActionRow, ToggleRow } from "../components/ToggleRow";
import { FontFamilies, Radii } from "../constants/theme";
import { useAppStore, useThemeColors } from "../store/useAppStore";

export default function SettingsScreen() {
  const router = useRouter();
  const colors = useThemeColors();

  const profile = useAppStore((s) => s.profile);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const settings = useAppStore((s) => s.settings);
  const cookieConsent = useAppStore((s) => s.cookieConsent);
  const toggleReadReceipts = useAppStore((s) => s.toggleReadReceipts);
  const toggleMessagePreviews = useAppStore((s) => s.toggleMessagePreviews);
  const setAppearance = useAppStore((s) => s.setAppearance);
  const resetCookies = useAppStore((s) => s.resetCookies);
  const logout = useAppStore((s) => s.logout);

  const [detailSheet, setDetailSheet] = useState<{
    title: string;
    badge: string;
    body: string;
  } | null>(null);

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => router.back()}
            style={({ pressed }) => [
              styles.backBtn,
              { backgroundColor: colors.secondaryFixed },
              pressed && { transform: [{ scale: 0.94 }] },
            ]}
          >
            <MaterialIcons
              name="arrow-back"
              size={22}
              color={colors.onSecondaryFixed}
            />
          </Pressable>
        </View>

        {/* Title */}
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: colors.onSurface }]}>
            Settings.
          </Text>
          <InkBadge label="Zap!" tone="tertiaryFixed" rotateDeg={-2} />
        </View>

        {/* Account & Privacy */}
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.primary }]}>
            ACCOUNT & PRIVACY
          </Text>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surfaceContainerLowest },
            ]}
          >
            <SettingsActionRow
              title="Account settings"
              subtitle="Phone, email, and username"
              chevronColor={colors.primary}
              onPress={() =>
                setDetailSheet({
                  title: "Account Settings",
                  badge: "ACCOUNT",
                  body: `Status: ${
                    isAuthenticated ? "Signed in" : "Guest / Demo"
                  }\nDisplay name: ${profile.name}\nHandle: @${
                    profile.username
                  }\nPhone: ${profile.phone || "+15550192834"}`,
                })
              }
            />
            <SettingsActionRow
              title="Blocked users"
              subtitle={`${settings.blockedUsersCount} contacts`}
              chevronColor={colors.secondary}
              onPress={() =>
                setDetailSheet({
                  title: "Blocked Users",
                  badge: "PRIVACY",
                  body: `${settings.blockedUsersCount} accounts are currently blocked from messaging you.`,
                })
              }
            />
            <SettingsActionRow
              title="Active devices"
              subtitle={`${settings.activeDevicesCount} sessions active`}
              chevronColor={colors.tertiary}
              onPress={() =>
                setDetailSheet({
                  title: "Active Devices",
                  badge: "SESSIONS",
                  body: `1. Mobile App (This device — Active now)\n2. Desktop Client (Lisbon — Last seen 2h ago)`,
                })
              }
            />
            <SettingsActionRow
              title="Cookies & session storage"
              subtitle={
                cookieConsent
                  ? `Preference: ${cookieConsent}`
                  : "Not configured yet"
              }
              chevronColor={colors.primary}
              showDivider={false}
              onPress={() =>
                setDetailSheet({
                  title: "Cookies & Storage",
                  badge: "COOKIES",
                  body: `Consent status: ${
                    cookieConsent ?? "Pending"
                  }\nStored keys: krypt_appearance, krypt_read_receipts, krypt_message_previews, krypt_username, krypt_display_name.`,
                })
              }
            />
          </View>
        </View>

        {/* Security */}
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>
            SECURITY
          </Text>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surfaceContainerLowest },
            ]}
          >
            <SettingsActionRow
              title="E2EE identity verification"
              subtitle="Safety numbers and key fingerprint"
              badge={settings.e2eeVerified ? "Verified" : undefined}
              chevronColor={colors.primary}
              onPress={() =>
                setDetailSheet({
                  title: "E2EE Key Fingerprint",
                  badge: "VERIFIED",
                  body: "Your 1-to-1 identity key is verified across 2 devices.\n\nFingerprint:\n4920 8173 6044 1295\n8831 0472 5519 3042",
                })
              }
            />
            <ToggleRow
              title="Read receipts"
              subtitle="Let others know when you’ve read messages"
              value={settings.readReceipts}
              onToggle={toggleReadReceipts}
            />
          </View>
        </View>

        {/* Notifications */}
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.tertiary }]}>
            NOTIFICATIONS
          </Text>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surfaceContainerLowest },
            ]}
          >
            <SettingsActionRow
              title="Notification settings"
              subtitle="Sounds, badges, and quiet hours"
              chevronColor={colors.tertiary}
              onPress={() =>
                setDetailSheet({
                  title: "Notifications",
                  badge: "ALERTS",
                  body: "Direct message chimes enabled. Quiet hours: 10:00 PM – 8:00 AM.",
                })
              }
            />
            <ToggleRow
              title="Message previews"
              subtitle="Show sender and text on lock screen"
              value={settings.messagePreviews}
              onToggle={toggleMessagePreviews}
            />
          </View>
        </View>

        {/* Appearance */}
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.primary }]}>
            APPEARANCE
          </Text>
          <View style={styles.themeGrid}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setAppearance("light")}
              style={({ pressed }) => [
                styles.themeCard,
                {
                  backgroundColor:
                    settings.appearance === "light"
                      ? colors.secondaryFixed
                      : colors.surfaceContainerLowest,
                },
                pressed && { transform: [{ scale: 0.98 }] },
              ]}
            >
              <View style={styles.themeCardTop}>
                <View
                  style={[
                    styles.swatch,
                    { backgroundColor: colors.primary },
                  ]}
                />
                {settings.appearance === "light" ? (
                  <MaterialIcons
                    name="check-circle"
                    size={20}
                    color={colors.secondary}
                  />
                ) : null}
              </View>
              <Text style={[styles.themeTitle, { color: colors.onSurface }]}>
                Warm Editorial Light
              </Text>
              <Text
                style={[styles.themeSub, { color: colors.onSurfaceVariant }]}
              >
                Paper & sage
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => setAppearance("dark")}
              style={({ pressed }) => [
                styles.themeCard,
                {
                  backgroundColor:
                    settings.appearance === "dark"
                      ? colors.secondaryFixed
                      : colors.surfaceContainerLowest,
                },
                pressed && { transform: [{ scale: 0.98 }] },
              ]}
            >
              <View style={styles.themeCardTop}>
                <View
                  style={[
                    styles.swatch,
                    { backgroundColor: colors.inverseSurface },
                  ]}
                />
                {settings.appearance === "dark" ? (
                  <MaterialIcons
                    name="check-circle"
                    size={20}
                    color={colors.secondary}
                  />
                ) : null}
              </View>
              <Text style={[styles.themeTitle, { color: colors.onSurface }]}>
                Dark
              </Text>
              <Text
                style={[styles.themeSub, { color: colors.onSurfaceVariant }]}
              >
                Charcoal & moss
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.logoutWrap}>
          <InkButton
            label="Log Out"
            variant="softPink"
            size="md"
            onPress={async () => {
              await logout();
              router.replace("/(auth)/login");
            }}
            fullWidth
          />
        </View>
      </ScrollView>

      <InkModal
        visible={detailSheet !== null}
        title={detailSheet?.title ?? ""}
        badge={detailSheet?.badge}
        onClose={() => setDetailSheet(null)}
      >
        <Text style={[styles.detailBody, { color: colors.onSurfaceVariant }]}>
          {detailSheet?.body}
        </Text>
        {detailSheet?.badge === "COOKIES" ? (
          <InkButton
            label="Reset Cookies"
            variant="softPink"
            size="md"
            onPress={() => {
              resetCookies();
              setDetailSheet(null);
            }}
            fullWidth
          />
        ) : null}
        <InkButton
          label="Done"
          size="md"
          onPress={() => setDetailSheet(null)}
          fullWidth
        />
      </InkModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scroll: {
    width: "100%",
    maxWidth: 448,
    alignSelf: "center",
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 40,
  },
  header: {
    paddingVertical: 6,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingTop: 16,
    paddingBottom: 24,
  },
  title: {
    fontFamily: FontFamilies.display,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.64,
  },
  section: {
    marginBottom: 26,
  },
  sectionLabel: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  card: {
    borderRadius: Radii.xl,
    overflow: "hidden",
  },
  themeGrid: {
    flexDirection: "row",
    gap: 12,
  },
  themeCard: {
    flex: 1,
    borderRadius: Radii.xl,
    padding: 16,
  },
  themeCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  swatch: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  themeTitle: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 15,
    lineHeight: 20,
  },
  themeSub: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  logoutWrap: {
    paddingTop: 4,
  },
  detailBody: {
    fontFamily: FontFamilies.body,
    fontSize: 14,
    lineHeight: 20,
  },
});
