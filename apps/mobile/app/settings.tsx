import React, { useEffect, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { Redirect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar } from "../components/Avatar";
import { InkBadge } from "../components/InkBadge";
import { InkButton } from "../components/InkButton";
import { InkModal } from "../components/InkModal";
import { SettingsActionRow, ToggleRow } from "../components/ToggleRow";
import { FontFamilies, inkShadow, Radii, webNoOutline } from "../constants/theme";
import { getNotificationPermission } from "../services/notifications";
import { useAppStore, useThemeColors } from "../store/useAppStore";

function pickWebImageDataUrl(): Promise<string | null> {
  if (Platform.OS !== "web" || typeof document === "undefined") {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new window.Image();
        img.onload = () => {
          const size = 256;
          const canvas = document.createElement("canvas");
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(null);
            return;
          }
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        img.onerror = () => resolve(null);
        img.src = String(reader.result || "");
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    };
    input.click();
  });
}

function formatSessionTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Recently";
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function SettingsScreen() {
  const router = useRouter();
  const colors = useThemeColors();

  const profile = useAppStore((s) => s.profile);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const authHydrated = useAppStore((s) => s.authHydrated);
  const settings = useAppStore((s) => s.settings);
  const sessions = useAppStore((s) => s.sessions);
  const blockedUsers = useAppStore((s) => s.blockedUsers);
  const cookieConsent = useAppStore((s) => s.cookieConsent);
  const loadSessions = useAppStore((s) => s.loadSessions);
  const revokeSession = useAppStore((s) => s.revokeSession);
  const revokeOtherSessions = useAppStore((s) => s.revokeOtherSessions);
  const loadBlockedUsers = useAppStore((s) => s.loadBlockedUsers);
  const unblockUser = useAppStore((s) => s.unblockUser);
  const toggleReadReceipts = useAppStore((s) => s.toggleReadReceipts);
  const toggleMessagePreviews = useAppStore((s) => s.toggleMessagePreviews);
  const browserNotificationsEnabled = useAppStore(
    (s) => s.browserNotificationsEnabled
  );
  const toggleBrowserNotifications = useAppStore(
    (s) => s.toggleBrowserNotifications
  );
  const setAppearance = useAppStore((s) => s.setAppearance);
  const updateProfile = useAppStore((s) => s.updateProfile);
  const resetCookies = useAppStore((s) => s.resetCookies);
  const logout = useAppStore((s) => s.logout);

  useEffect(() => {
    if (isAuthenticated) {
      void loadSessions();
      void loadBlockedUsers();
    }
  }, [isAuthenticated, loadSessions, loadBlockedUsers]);

  const [detailSheet, setDetailSheet] = useState<{
    kind: "info" | "cookies" | "sessions" | "blocked" | "avatar";
    title: string;
    badge: string;
    body?: string;
  } | null>(null);
  const [draftAvatar, setDraftAvatar] = useState(profile.avatar);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const openAvatarEditor = () => {
    setDraftAvatar(profile.avatar);
    setAvatarError(null);
    setDetailSheet({
      kind: "avatar",
      title: "Profile Picture",
      badge: "AVATAR",
    });
  };

  const saveAvatarValue = async (nextUri: string) => {
    setAvatarSaving(true);
    setAvatarError(null);
    const res = await updateProfile({ avatar: nextUri.trim() });
    setAvatarSaving(false);
    if (!res.ok) {
      setAvatarError(res.error || "Could not update profile picture.");
      return;
    }
    setDetailSheet(null);
  };

  if (authHydrated && !isAuthenticated) {
    return <Redirect href="/(auth)/login" />;
  }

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
            <Pressable
              accessibilityRole="button"
              onPress={openAvatarEditor}
              style={({ pressed }) => [
                styles.avatarSettingRow,
                {
                  borderBottomWidth: StyleSheet.hairlineWidth,
                  borderBottomColor: colors.outlineVariant + "60",
                },
                pressed && { backgroundColor: colors.primaryFixed + "40" },
              ]}
            >
              <View style={styles.avatarSettingLeft}>
                <Avatar
                  uri={profile.avatar}
                  name={profile.name}
                  size={38}
                  bgTone={colors.primaryFixed}
                />
                <View>
                  <Text
                    style={[
                      styles.avatarSettingTitle,
                      { color: colors.onSurface },
                    ]}
                  >
                    Profile picture
                  </Text>
                  <Text
                    style={[
                      styles.avatarSettingSub,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    {profile.avatar ? "Custom photo set" : "Default avatar"}
                  </Text>
                </View>
              </View>
              <MaterialIcons
                name="chevron-right"
                size={20}
                color={colors.primary}
              />
            </Pressable>

            <SettingsActionRow
              title="Account settings"
              subtitle="Phone and @username"
              chevronColor={colors.primary}
              onPress={() =>
                setDetailSheet({
                  kind: "info",
                  title: "Account Settings",
                  badge: "ACCOUNT",
                  body: `Status: ${
                    isAuthenticated ? "Signed in" : "Signed out"
                  }\nDisplay name: ${profile.name}\nHandle: @${
                    profile.username
                  }\nPhone: ${profile.phone || "Not set"}`,
                })
              }
            />
            <SettingsActionRow
              title="Blocked users"
              subtitle={
                blockedUsers.length === 0
                  ? "None"
                  : `${blockedUsers.length} ${
                      blockedUsers.length === 1 ? "contact" : "contacts"
                    }`
              }
              chevronColor={colors.secondary}
              onPress={() => {
                void loadBlockedUsers();
                setDetailSheet({
                  kind: "blocked",
                  title: "Blocked Users",
                  badge: "PRIVACY",
                });
              }}
            />
            <SettingsActionRow
              title="Active devices"
              subtitle={`${sessions.length || profile.activeSessionsCount || 1} ${
                (sessions.length || profile.activeSessionsCount || 1) === 1
                  ? "session active"
                  : "sessions active"
              }`}
              chevronColor={colors.tertiary}
              onPress={() => {
                void loadSessions();
                setDetailSheet({
                  kind: "sessions",
                  title: "Active Devices",
                  badge: "SESSIONS",
                });
              }}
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
                  kind: "cookies",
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

        {/* Messaging & Privacy */}
        <View style={styles.section}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>
            MESSAGING & PRIVACY
          </Text>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surfaceContainerLowest },
            ]}
          >
            <ToggleRow
              title="Read receipts"
              subtitle="Let others know when you’ve read messages"
              value={settings.readReceipts}
              onToggle={toggleReadReceipts}
            />
            <ToggleRow
              title="Message previews"
              subtitle="Show message text in conversation list & notifications"
              value={settings.messagePreviews}
              onToggle={toggleMessagePreviews}
            />
            <ToggleRow
              title="Browser notifications"
              subtitle={
                getNotificationPermission() === "denied"
                  ? "Blocked in browser site settings"
                  : getNotificationPermission() === "unsupported"
                  ? "Web browser only"
                  : "Alert when new messages or calls arrive"
              }
              value={browserNotificationsEnabled}
              onToggle={() => void toggleBrowserNotifications()}
              showDivider={false}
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
        {detailSheet?.body ? (
          <Text style={[styles.detailBody, { color: colors.onSurfaceVariant }]}>
            {detailSheet.body}
          </Text>
        ) : null}

        {detailSheet?.kind === "sessions" ? (
          <View style={styles.sheetList}>
            {sessions.length === 0 ? (
              <Text
                style={[styles.detailBody, { color: colors.onSurfaceVariant }]}
              >
                No active sessions found.
              </Text>
            ) : (
              sessions.map((sess) => (
                <View
                  key={sess.id}
                  style={[
                    styles.sheetRow,
                    { backgroundColor: colors.surfaceContainerLow },
                  ]}
                >
                  <View style={styles.sheetRowMeta}>
                    <Text
                      style={[styles.sheetRowTitle, { color: colors.onSurface }]}
                    >
                      {sess.deviceLabel}
                      {sess.isCurrent ? " (This device)" : ""}
                    </Text>
                    <Text
                      style={[
                        styles.sheetRowSub,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      Last active: {formatSessionTime(sess.lastSeenAt)}
                    </Text>
                  </View>
                  {!sess.isCurrent ? (
                    <Pressable
                      onPress={() => void revokeSession(sess.id)}
                      style={[
                        styles.sheetActionBtn,
                        { backgroundColor: colors.tertiaryFixed },
                      ]}
                    >
                      <Text
                        style={[
                          styles.sheetActionText,
                          { color: colors.onTertiaryFixed },
                        ]}
                      >
                        Revoke
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ))
            )}
            {sessions.some((s) => !s.isCurrent) ? (
              <InkButton
                label="Revoke Other Sessions"
                variant="softPink"
                size="md"
                onPress={() => void revokeOtherSessions()}
                fullWidth
              />
            ) : null}
          </View>
        ) : null}

        {detailSheet?.kind === "blocked" ? (
          <View style={styles.sheetList}>
            {blockedUsers.length === 0 ? (
              <Text
                style={[styles.detailBody, { color: colors.onSurfaceVariant }]}
              >
                You haven’t blocked any accounts.
              </Text>
            ) : (
              blockedUsers.map((user) => (
                <View
                  key={user.id}
                  style={[
                    styles.sheetRow,
                    { backgroundColor: colors.surfaceContainerLow },
                  ]}
                >
                  <View style={styles.sheetRowMeta}>
                    <Text
                      style={[styles.sheetRowTitle, { color: colors.onSurface }]}
                    >
                      {user.name}
                    </Text>
                    <Text
                      style={[
                        styles.sheetRowSub,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      {user.username}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => void unblockUser(user.id)}
                    style={[
                      styles.sheetActionBtn,
                      { backgroundColor: colors.primaryFixed },
                    ]}
                  >
                    <Text
                      style={[
                        styles.sheetActionText,
                        { color: colors.onPrimaryFixed },
                      ]}
                    >
                      Unblock
                    </Text>
                  </Pressable>
                </View>
              ))
            )}
          </View>
        ) : null}

        {detailSheet?.kind === "avatar" ? (
          <View style={styles.avatarEditor}>
            <View style={styles.avatarPreviewWrap}>
              <Avatar
                uri={draftAvatar}
                name={profile.name}
                size={88}
                bgTone={colors.primaryFixed}
                inkBorder
              />
              <Text
                style={[
                  styles.avatarHint,
                  { color: colors.onSurfaceVariant },
                ]}
              >
                {draftAvatar ? "Custom preview" : "Default initials avatar"}
              </Text>
            </View>

            {Platform.OS === "web" ? (
              <InkButton
                label="Choose Photo from Device"
                variant="softPurple"
                size="md"
                onPress={async () => {
                  const picked = await pickWebImageDataUrl();
                  if (picked) {
                    setDraftAvatar(picked);
                    setAvatarError(null);
                  }
                }}
                fullWidth
              />
            ) : null}

            <View style={styles.avatarUrlField}>
              <Text style={[styles.avatarUrlLabel, { color: colors.primary }]}>
                OR IMAGE URL
              </Text>
              <TextInput
                value={draftAvatar.startsWith("data:") ? "" : draftAvatar}
                onChangeText={(val) => {
                  setDraftAvatar(val);
                  setAvatarError(null);
                }}
                placeholder="https://example.com/photo.jpg"
                placeholderTextColor={colors.outline}
                autoCapitalize="none"
                autoCorrect={false}
                style={[
                  styles.avatarUrlInput,
                  {
                    backgroundColor: colors.surfaceContainerLow,
                    color: colors.onSurface,
                  },
                  inkShadow("sm", colors.ink),
                ]}
              />
            </View>

            {avatarError ? (
              <Text style={[styles.avatarErrorText, { color: colors.error }]}>
                {avatarError}
              </Text>
            ) : null}

            <View style={styles.avatarBtnRow}>
              <InkButton
                label="Use Default"
                variant="surface"
                size="md"
                disabled={avatarSaving}
                onPress={() => {
                  setDraftAvatar("");
                  void saveAvatarValue("");
                }}
                style={{ flex: 1 }}
              />
              <InkButton
                label={avatarSaving ? "Saving..." : "Save"}
                variant="primary"
                size="md"
                disabled={avatarSaving}
                onPress={() => void saveAvatarValue(draftAvatar)}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : null}

        {detailSheet?.kind === "cookies" ? (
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
        {detailSheet?.kind !== "avatar" ? (
          <InkButton
            label="Done"
            size="md"
            onPress={() => setDetailSheet(null)}
            fullWidth
          />
        ) : null}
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
  sheetList: {
    gap: 10,
  },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radii.xl,
  },
  sheetRowMeta: {
    flex: 1,
    minWidth: 0,
  },
  sheetRowTitle: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 14,
  },
  sheetRowSub: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
  },
  sheetActionBtn: {
    borderRadius: Radii.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  sheetActionText: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
  },
  avatarSettingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  avatarSettingLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatarSettingTitle: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 15,
    lineHeight: 20,
  },
  avatarSettingSub: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    lineHeight: 16,
  },
  avatarEditor: {
    gap: 14,
  },
  avatarPreviewWrap: {
    alignItems: "center",
    gap: 8,
  },
  avatarHint: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
  },
  avatarUrlField: {
    gap: 6,
  },
  avatarUrlLabel: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    letterSpacing: 0.5,
  },
  avatarUrlInput: {
    borderRadius: Radii.xl,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: FontFamilies.body,
    fontSize: 14,
    ...webNoOutline,
  },
  avatarErrorText: {
    fontFamily: FontFamilies.bodySemi,
    fontSize: 13,
  },
  avatarBtnRow: {
    flexDirection: "row",
    gap: 10,
  },
});
