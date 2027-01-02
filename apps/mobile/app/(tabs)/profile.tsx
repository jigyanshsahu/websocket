import React, { useCallback, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import { MaterialIcons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar } from "../../components/Avatar";
import { CanvasBackground } from "../../components/CanvasBackground";
import { InkBadge } from "../../components/InkBadge";
import { InkButton } from "../../components/InkButton";
import { OfflineStatusBanner } from "../../components/OfflineStatusBanner";
import { ProfileQrMatrix } from "../../components/ProfileQrMatrix";
import { QrFriendModal } from "../../components/QrFriendModal";
import { TopAppBar } from "../../components/TopAppBar";
import { FontFamilies, InkGradients, inkShadow, Radii, webBlur, webGradient, webNoOutline } from "../../constants/theme";
import { useResponsiveLayout } from "../../hooks/useResponsiveLayout";
import { buildFriendInviteLink } from "../../services/links";
import { useAppStore, useThemeColors } from "../../store/useAppStore";

export default function ProfileScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const appearance = useAppStore((s) => s.settings.appearance);
  const grads = appearance === "dark" ? InkGradients.dark : InkGradients.light;
  const { isDesktop } = useResponsiveLayout();

  const profile = useAppStore((s) => s.profile);
  const settings = useAppStore((s) => s.settings);
  const updateProfile = useAppStore((s) => s.updateProfile);
  const uploadAvatar = useAppStore((s) => s.uploadAvatar);
  const removeAvatar = useAppStore((s) => s.removeAvatar);
  const loadSessions = useAppStore((s) => s.loadSessions);
  const loadBlockedUsers = useAppStore((s) => s.loadBlockedUsers);

  useFocusEffect(
    useCallback(() => {
      void loadSessions();
      void loadBlockedUsers();
    }, [loadSessions, loadBlockedUsers])
  );

  const [copied, setCopied] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrModalTab, setQrModalTab] = useState<"scan" | "my-qr">("my-qr");
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [draftName, setDraftName] = useState(profile.name);
  const [draftUsername, setDraftUsername] = useState(profile.username);
  const [draftBio, setDraftBio] = useState(profile.bio);

  const handleCopy = async () => {
    await Clipboard.setStringAsync(`@${profile.username}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const openEditor = () => {
    setDraftName(profile.name);
    setDraftUsername(profile.username);
    setDraftBio(profile.bio);
    setSaveError(null);
    setEditOpen(true);
  };

  const pickAndUploadAvatar = async () => {
    setSaveError(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setSaveError("Media library permission is required to choose a photo.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setAvatarBusy(true);
    try {
      const resp = await fetch(asset.uri);
      const blob = await resp.blob();
      const uploaded = await uploadAvatar(
        blob,
        asset.mimeType || blob.type || "image/jpeg"
      );
      if (!uploaded.ok) {
        setSaveError(uploaded.error || "Could not upload profile picture.");
      }
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Could not read selected image."
      );
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setSaveError(null);
    setAvatarBusy(true);
    const res = await removeAvatar();
    setAvatarBusy(false);
    if (!res.ok) {
      setSaveError(res.error || "Could not remove profile picture.");
    }
  };

  const saveProfile = async () => {
    const cleanName = draftName.trim();
    if (cleanName.length < 2) {
      setSaveError("Display name must be at least 2 characters.");
      return;
    }
    const cleanHandle = draftUsername
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._]/g, "");
    if (cleanHandle.length < 3 || cleanHandle.length > 24) {
      setSaveError("Username must be 3–24 letters, numbers, dots, or underscores.");
      return;
    }

    setSaving(true);
    setSaveError(null);
    const res = await updateProfile({
      name: cleanName,
      username: cleanHandle,
      bio: draftBio.trim(),
    });
    setSaving(false);

    if (!res.ok) {
      setSaveError(res.error || "Could not update profile.");
      return;
    }
    setEditOpen(false);
  };

  const sessionsCount = profile.activeSessionsCount ?? 1;
  const securityItems = [
    {
      key: "sessions",
      icon: "devices" as const,
      title: "Active Sessions",
      subtitle: `${sessionsCount} ${sessionsCount === 1 ? "device" : "devices"} signed in`,
      badgeBg: colors.primaryFixed,
      badgeFg: colors.primary,
    },
    {
      key: "blocked",
      icon: "block" as const,
      title: "Blocked Users",
      subtitle:
        profile.blockedCount === 0
          ? "None"
          : `${profile.blockedCount} ${profile.blockedCount === 1 ? "account" : "accounts"}`,
      badgeBg: colors.tertiaryFixed,
      badgeFg: colors.tertiary,
    },
    {
      key: "privacy",
      icon: "tune" as const,
      title: "Privacy & Appearance",
      subtitle: `Read receipts ${settings.readReceipts ? "on" : "off"} • ${
        settings.appearance === "dark" ? "Dark" : "Light"
      }`,
      badgeBg: colors.secondaryFixed,
      badgeFg: colors.secondary,
    },
  ];

  return (
    <CanvasBackground tone="surface">
      <SafeAreaView edges={["top"]} style={styles.safe}>
        {!isDesktop ? (
          <TopAppBar
            title="Profile"
            accentPeriod
            onMenuPress={() => router.push("/settings")}
            onSearchPress={() => router.push("/(tabs)")}
          />
        ) : null}

        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            isDesktop && styles.desktopScroll,
          ]}
          showsVerticalScrollIndicator={false}
        >
          <OfflineStatusBanner />

          {isDesktop ? (
            <View style={styles.desktopHeader}>
              <Text style={[styles.desktopHeading, { color: colors.onSurface }]}>
                Profile.
              </Text>
              <View
                style={[
                  styles.activeNowPill,
                  { backgroundColor: colors.secondaryFixed },
                ]}
              >
                <View
                  style={[
                    styles.activeDot,
                    { backgroundColor: colors.secondaryContainer },
                  ]}
                />
                <Text
                  style={[
                    styles.activeNowText,
                    { color: colors.onSecondaryFixedVariant },
                  ]}
                >
                  Active Now
                </Text>
              </View>
            </View>
          ) : null}

          {/* Editorial Profile Identity */}
          <View
            style={[
              styles.identitySection,
              isDesktop && [
                styles.desktopHeroCard,
                { backgroundColor: colors.surfaceContainerLowest + "EA" },
                webBlur(12),
              ],
            ]}
          >
            <View
              style={[
                styles.avatarRow,
                isDesktop && styles.desktopAvatarRow,
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Change profile picture in settings"
                onPress={() => router.push("/settings")}
                style={({ pressed }) => [
                  styles.avatarPressable,
                  pressed && { opacity: 0.88 },
                ]}
              >
                <Avatar
                  uri={profile.avatar}
                  name={profile.name}
                  size={isDesktop ? 96 : 112}
                  bgTone={colors.primaryFixed}
                />
                <View
                  style={[
                    styles.avatarEditBadge,
                    {
                      backgroundColor: colors.surfaceContainerLowest,
                      borderColor: colors.ink,
                    },
                  ]}
                >
                  <MaterialIcons
                    name="photo-camera"
                    size={16}
                    color={colors.primary}
                  />
                </View>
              </Pressable>

              {isDesktop ? (
                <View style={styles.desktopIdentityMeta}>
                  <View style={styles.desktopNameRow}>
                    <Text style={[styles.name, { color: colors.onSurface }]}>
                      {profile.name}
                    </Text>
                    <InkBadge label="Verified" tone="primaryFixed" />
                  </View>
                  <View style={styles.desktopHandleRow}>
                    <Text style={[styles.handle, { color: colors.secondary }]}>
                      @{profile.username}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={handleCopy}
                      style={({ pressed }) => [
                        styles.inlineCopyPill,
                        { backgroundColor: colors.surfaceContainerLow },
                        pressed && { opacity: 0.8 },
                      ]}
                    >
                      <MaterialIcons
                        name="content-copy"
                        size={14}
                        color={colors.primary}
                      />
                      <Text
                        style={[
                          styles.inlineCopyText,
                          { color: colors.primary },
                        ]}
                      >
                        {copied ? "Copied!" : `Copy @${profile.username}`}
                      </Text>
                    </Pressable>
                  </View>
                  <Text
                    style={[
                      styles.bio,
                      styles.desktopBio,
                      { color: colors.onSurfaceVariant },
                    ]}
                  >
                    {profile.bio}
                  </Text>
                </View>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={openEditor}
                style={({ pressed }) => [
                  styles.editBtn,
                  { backgroundColor: colors.primaryContainer },
                  webGradient(grads.primaryAction),
                  pressed && { transform: [{ scale: 0.96 }] },
                ]}
              >
                <Text style={[styles.editBtnText, { color: colors.onPrimary }]}>
                  Edit Profile
                </Text>
              </Pressable>
            </View>

            {!isDesktop ? (
              <View style={styles.bioBlock}>
                <Text style={[styles.name, { color: colors.onSurface }]}>
                  {profile.name}
                </Text>
                <Text style={[styles.handle, { color: colors.secondary }]}>
                  @{profile.username}
                </Text>
                <Text style={[styles.bio, { color: colors.onSurfaceVariant }]}>
                  {profile.bio}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={isDesktop ? styles.desktopColumns : styles.mobileStack}>
            {/* Share Profile QR Card */}
            <View
              style={[
                styles.shareCard,
                isDesktop && styles.desktopColCard,
                {
                  backgroundColor: isDesktop
                    ? colors.surfaceContainerLowest
                    : colors.surfaceContainerLow,
                },
              ]}
            >
              <View style={styles.shareLeft}>
                <InkBadge label="SHARE PROFILE" tone="secondaryFixed" />
                <Text style={[styles.shareTitle, { color: colors.onSurface }]}>
                  Direct Invitation
                </Text>
                <Text
                  style={[styles.shareSub, { color: colors.onSurfaceVariant }]}
                >
                  Share your handle to start a private thread.
                </Text>

                <Pressable
                  accessibilityRole="button"
                  onPress={handleCopy}
                  style={({ pressed }) => [
                    styles.copyBtn,
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <MaterialIcons
                    name="content-copy"
                    size={16}
                    color={colors.primary}
                  />
                  <Text style={[styles.copyLabel, { color: colors.primary }]}>
                    {copied ? "Copied to clipboard" : `Copy @${profile.username}`}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setQrModalTab("scan");
                    setQrModalOpen(true);
                  }}
                  style={({ pressed }) => [
                    styles.copyBtn,
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <MaterialIcons
                    name="qr-code-scanner"
                    size={16}
                    color={colors.secondary}
                  />
                  <Text style={[styles.copyLabel, { color: colors.secondary }]}>
                    Scan Friend QR
                  </Text>
                </Pressable>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Enlarge friend QR code"
                onPress={() => {
                  setQrModalTab("my-qr");
                  setQrModalOpen(true);
                }}
              >
                <ProfileQrMatrix
                  value={buildFriendInviteLink(profile.username)}
                  size={84}
                />
              </Pressable>
            </View>

            {/* Privacy & Security Section */}
            <View
              style={[
                styles.privacySection,
                isDesktop && styles.desktopColCard,
              ]}
            >
              <Text style={[styles.sectionKicker, { color: colors.primary }]}>
                PRIVACY & SECURITY
              </Text>

              <View
                style={[
                  styles.privacyCard,
                  {
                    backgroundColor: isDesktop
                      ? colors.surfaceContainerLowest
                      : colors.surfaceContainerLow,
                  },
                ]}
              >
                {securityItems.map((item, idx) => (
                  <Pressable
                    key={item.key}
                    accessibilityRole="button"
                    onPress={() => router.push("/settings")}
                    style={({ pressed }) => [
                      styles.privacyRow,
                      idx < securityItems.length - 1 && {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: colors.outlineVariant + "60",
                      },
                      pressed && { backgroundColor: colors.primaryFixed + "40" },
                    ]}
                  >
                    <View style={styles.privacyLeft}>
                      <View
                        style={[
                          styles.privacyIcon,
                          { backgroundColor: item.badgeBg },
                        ]}
                      >
                        <MaterialIcons
                          name={item.icon}
                          size={18}
                          color={item.badgeFg}
                        />
                      </View>
                      <View>
                        <Text
                          style={[
                            styles.privacyTitle,
                            { color: colors.onSurface },
                          ]}
                        >
                          {item.title}
                        </Text>
                        <Text
                          style={[
                            styles.privacySub,
                            { color: colors.onSurfaceVariant },
                          ]}
                        >
                          {item.subtitle}
                        </Text>
                      </View>
                    </View>

                    <MaterialIcons
                      name="chevron-right"
                      size={20}
                      color={colors.onSurface}
                    />
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        </ScrollView>

      <QrFriendModal
        visible={qrModalOpen}
        initialTab={qrModalTab}
        onClose={() => setQrModalOpen(false)}
        onOpenChat={(cid) => router.push(`/chat/${cid}`)}
      />

      {/* Edit Profile Modal */}
      <Modal
        visible={editOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setEditOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.surfaceContainerLowest },
              inkShadow("md", colors.ink),
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.onSurface }]}>
              Edit Profile
            </Text>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                padding: 12,
                borderRadius: Radii.lg,
                backgroundColor: colors.surfaceContainerLow,
              }}
            >
              <Avatar uri={profile.avatar} name={profile.name} size={48} />
              <View style={{ flex: 1, gap: 6 }}>
                <Text
                  style={{
                    fontFamily: FontFamilies.display,
                    fontSize: 13,
                    color: colors.onSurface,
                  }}
                >
                  Profile Photo (Cloudinary)
                </Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <InkButton
                    label={avatarBusy ? "Uploading..." : "Upload Photo"}
                    variant="primary"
                    size="sm"
                    disabled={avatarBusy}
                    onPress={() => void pickAndUploadAvatar()}
                  />
                  {/^https?:\/\//i.test(profile.avatar || "") ? (
                    <InkButton
                      label="Remove"
                      variant="surface"
                      size="sm"
                      disabled={avatarBusy}
                      onPress={() => void handleRemoveAvatar()}
                    />
                  ) : null}
                </View>
              </View>
            </View>

            <View style={styles.modalField}>
              <Text style={[styles.modalLabel, { color: colors.primary }]}>
                DISPLAY NAME
              </Text>
              <TextInput
                value={draftName}
                onChangeText={setDraftName}
                style={[
                  styles.modalInput,
                  {
                    backgroundColor: colors.surfaceContainerLow,
                    color: colors.onSurface,
                  },
                  inkShadow("sm", colors.ink),
                ]}
              />
            </View>

            <View style={styles.modalField}>
              <Text style={[styles.modalLabel, { color: colors.primary }]}>
                USERNAME
              </Text>
              <TextInput
                value={draftUsername}
                onChangeText={setDraftUsername}
                autoCapitalize="none"
                autoCorrect={false}
                style={[
                  styles.modalInput,
                  {
                    backgroundColor: colors.surfaceContainerLow,
                    color: colors.onSurface,
                  },
                  inkShadow("sm", colors.ink),
                ]}
              />
            </View>

            <View style={styles.modalField}>
              <Text style={[styles.modalLabel, { color: colors.primary }]}>
                BIO
              </Text>
              <TextInput
                value={draftBio}
                onChangeText={setDraftBio}
                multiline
                style={[
                  styles.modalInput,
                  styles.modalTextArea,
                  {
                    backgroundColor: colors.surfaceContainerLow,
                    color: colors.onSurface,
                  },
                  inkShadow("sm", colors.ink),
                ]}
              />
            </View>

            {saveError ? (
              <Text style={[styles.saveError, { color: colors.error }]}>
                {saveError}
              </Text>
            ) : null}

            <View style={styles.modalActions}>
              <InkButton
                label="Cancel"
                variant="surface"
                size="md"
                onPress={() => setEditOpen(false)}
                style={{ flex: 1 }}
              />
              <InkButton
                label={saving ? "Saving..." : "Save"}
                variant="primary"
                size="md"
                disabled={saving}
                onPress={() => void saveProfile()}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
      </SafeAreaView>
    </CanvasBackground>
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
    paddingHorizontal: 18,
    paddingTop: 24,
    paddingBottom: 40,
    gap: 28,
  },
  desktopScroll: {
    maxWidth: 980,
    paddingHorizontal: 36,
    paddingTop: 32,
    paddingBottom: 56,
    gap: 24,
  },
  desktopHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  desktopHeading: {
    fontFamily: FontFamilies.display,
    fontSize: 38,
    lineHeight: 44,
    letterSpacing: -0.7,
  },
  activeNowPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.full,
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  activeNowText: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
  },
  identitySection: {
    gap: 18,
  },
  desktopHeroCard: {
    borderRadius: Radii.xxl,
    padding: 28,
  },
  avatarRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  desktopAvatarRow: {
    gap: 24,
    alignItems: "center",
  },
  desktopIdentityMeta: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  desktopNameRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
  },
  desktopHandleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
  },
  inlineCopyPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.full,
  },
  inlineCopyText: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
  },
  desktopBio: {
    maxWidth: 520,
  },
  mobileStack: {
    gap: 28,
  },
  desktopColumns: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 24,
  },
  desktopColCard: {
    flex: 1,
  },
  avatarPressable: {
    position: "relative",
  },
  avatarEditBadge: {
    position: "absolute",
    bottom: 2,
    right: 2,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  editBtn: {
    paddingHorizontal: 24,
    paddingVertical: 11,
    borderRadius: Radii.full,
  },
  editBtnText: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.24,
  },
  bioBlock: {
    gap: 4,
  },
  name: {
    fontFamily: FontFamilies.display,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.64,
  },
  handle: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 14,
    lineHeight: 20,
  },
  bio: {
    fontFamily: FontFamilies.body,
    fontSize: 13,
    lineHeight: 18,
    paddingTop: 4,
    maxWidth: 300,
  },
  shareCard: {
    borderRadius: Radii.xl,
    padding: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
  },
  shareLeft: {
    flex: 1,
    gap: 4,
  },
  shareTitle: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 15,
    lineHeight: 20,
    paddingTop: 4,
  },
  shareSub: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    lineHeight: 16,
  },
  copyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingTop: 8,
  },
  copyLabel: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
    lineHeight: 16,
  },
  privacySection: {
    gap: 10,
  },
  sectionKicker: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.5,
    paddingHorizontal: 4,
  },
  privacyCard: {
    borderRadius: Radii.xl,
    overflow: "hidden",
  },
  privacyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  privacyLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  privacyIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  privacyTitle: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 14,
    lineHeight: 20,
  },
  privacySub: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    lineHeight: 16,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(23, 24, 21, 0.4)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 380,
    borderRadius: Radii.xxl,
    padding: 20,
    gap: 16,
  },
  modalTitle: {
    fontFamily: FontFamilies.display,
    fontSize: 22,
  },
  modalField: {
    gap: 6,
  },
  modalLabel: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    letterSpacing: 0.5,
  },
  modalInput: {
    borderRadius: Radii.xl,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: FontFamilies.body,
    fontSize: 15,
    ...webNoOutline,
  },
  modalTextArea: {
    minHeight: 76,
    textAlignVertical: "top",
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
    paddingTop: 4,
  },
  saveError: {
    fontFamily: FontFamilies.bodySemi,
    fontSize: 13,
  },
});
