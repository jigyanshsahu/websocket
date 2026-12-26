import React, { useState } from "react";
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
import { MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar } from "../../components/Avatar";
import { InkBadge } from "../../components/InkBadge";
import { InkButton } from "../../components/InkButton";
import { ProfileQrMatrix } from "../../components/ProfileQrMatrix";
import { TopAppBar } from "../../components/TopAppBar";
import { FontFamilies, inkShadow, Radii } from "../../constants/theme";
import { useAppStore, useThemeColors } from "../../store/useAppStore";

export default function ProfileScreen() {
  const router = useRouter();
  const colors = useThemeColors();

  const profile = useAppStore((s) => s.profile);
  const updateProfile = useAppStore((s) => s.updateProfile);

  const [copied, setCopied] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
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
    setEditOpen(true);
  };

  const saveProfile = () => {
    const cleanHandle = draftUsername
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._]/g, "");
    updateProfile({
      name: draftName.trim() || profile.name,
      username: cleanHandle || profile.username,
      bio: draftBio.trim() || profile.bio,
    });
    setEditOpen(false);
  };

  const securityItems = [
    {
      key: "e2ee",
      icon: "verified-user" as const,
      title: "E2EE Keys",
      subtitle: `Verified ${profile.verifiedDevices} devices`,
      badgeBg: colors.primaryFixed,
      badgeFg: colors.primary,
    },
    {
      key: "passcode",
      icon: "lock" as const,
      title: "Passcode",
      subtitle: profile.passcodeLabel,
      badgeBg: colors.secondaryFixed,
      badgeFg: colors.secondary,
    },
    {
      key: "blocked",
      icon: "block" as const,
      title: "Blocked Users",
      subtitle:
        profile.blockedCount === 0
          ? "None"
          : `${profile.blockedCount} contacts`,
      badgeBg: colors.tertiaryFixed,
      badgeFg: colors.tertiary,
    },
  ];

  return (
    <SafeAreaView
      edges={["top"]}
      style={[styles.safe, { backgroundColor: colors.surface }]}
    >
      <TopAppBar
        title="Conversations"
        accentPeriod
        onMenuPress={() => router.push("/settings")}
        onSearchPress={() => router.push("/(tabs)")}
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* Editorial Profile Identity */}
        <View style={styles.identitySection}>
          <View style={styles.avatarRow}>
            <Avatar
              uri={profile.avatar}
              name={profile.name}
              size={112}
              bgTone={colors.primaryFixed}
            />

            <Pressable
              accessibilityRole="button"
              onPress={openEditor}
              style={({ pressed }) => [
                styles.editBtn,
                { backgroundColor: colors.primaryContainer },
                pressed && { transform: [{ scale: 0.96 }] },
              ]}
            >
              <Text style={[styles.editBtnText, { color: colors.onPrimary }]}>
                Edit Profile
              </Text>
            </Pressable>
          </View>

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
        </View>

        {/* Share Profile QR Card */}
        <View
          style={[
            styles.shareCard,
            { backgroundColor: colors.surfaceContainerLow },
          ]}
        >
          <View style={styles.shareLeft}>
            <InkBadge label="SHARE PROFILE" tone="secondaryFixed" />
            <Text style={[styles.shareTitle, { color: colors.onSurface }]}>
              Direct Invitation
            </Text>
            <Text style={[styles.shareSub, { color: colors.onSurfaceVariant }]}>
              Scan to start an encrypted thread.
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
          </View>

          <ProfileQrMatrix />
        </View>

        {/* Privacy & Security Section */}
        <View style={styles.privacySection}>
          <Text style={[styles.sectionKicker, { color: colors.primary }]}>
            PRIVACY & SECURITY
          </Text>

          <View
            style={[
              styles.privacyCard,
              { backgroundColor: colors.surfaceContainerLow },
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
                      style={[styles.privacyTitle, { color: colors.onSurface }]}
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
      </ScrollView>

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

            <View style={styles.modalActions}>
              <InkButton
                label="Cancel"
                variant="surface"
                size="md"
                onPress={() => setEditOpen(false)}
                style={{ flex: 1 }}
              />
              <InkButton
                label="Save"
                variant="primary"
                size="md"
                onPress={saveProfile}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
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
    paddingHorizontal: 18,
    paddingTop: 24,
    paddingBottom: 40,
    gap: 28,
  },
  identitySection: {
    gap: 18,
  },
  avatarRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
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
});
