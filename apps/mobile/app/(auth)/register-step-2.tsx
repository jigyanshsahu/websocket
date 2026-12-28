import React, { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { Href, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { CanvasBackground } from "../../components/CanvasBackground";
import { InkBadge } from "../../components/InkBadge";
import { InkButton } from "../../components/InkButton";
import { KryptLogo } from "../../components/KryptLogo";
import { FontFamilies, inkShadow, Radii, webBlur, webNoOutline } from "../../constants/theme";
import { useDebounce } from "../../hooks/useDebounce";
import { useResponsiveLayout } from "../../hooks/useResponsiveLayout";
import { apiService } from "../../services/api";
import { useAppStore, useThemeColors } from "../../store/useAppStore";

export default function RegisterStep2Screen() {
  const router = useRouter();
  const colors = useThemeColors();
  const { isDesktop } = useResponsiveLayout();

  const authDraft = useAppStore((s) => s.authDraft);
  const authLoading = useAppStore((s) => s.authLoading);
  const authError = useAppStore((s) => s.authError);
  const completeRegistration = useAppStore((s) => s.completeRegistration);
  const clearAuthFeedback = useAppStore((s) => s.clearAuthFeedback);

  const [fullName, setFullName] = useState(authDraft.fullName);
  const [username, setUsername] = useState(
    authDraft.username === "claravance" ? "" : authDraft.username
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(
    null
  );

  const sanitizedUsername = username
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, "");
  const debouncedUsername = useDebounce(sanitizedUsername, 250);

  useEffect(() => {
    let cancelled = false;
    if (debouncedUsername.length < 3) {
      setUsernameAvailable(null);
      return;
    }
    apiService
      .checkUsername(debouncedUsername)
      .then((res) => {
        if (!cancelled) setUsernameAvailable(res.available);
      })
      .catch(() => {
        if (!cancelled) setUsernameAvailable(null);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedUsername]);

  const handleComplete = async () => {
    if (fullName.trim().length < 2) {
      setErrorMsg("Please enter your full name (at least 2 characters).");
      return;
    }
    if (sanitizedUsername.length < 3) {
      setErrorMsg("Username must be at least 3 characters.");
      return;
    }
    if (usernameAvailable === false) {
      setErrorMsg(`@${sanitizedUsername} is already taken.`);
      return;
    }
    setErrorMsg(null);
    clearAuthFeedback();
    const ok = await completeRegistration(fullName.trim(), sanitizedUsername);
    if (ok) {
      const { postAuthRedirect, pendingConnectUsername, setPostAuthRedirect } =
        useAppStore.getState();
      if (pendingConnectUsername) {
        router.replace("/(tabs)/discover");
      } else if (postAuthRedirect) {
        setPostAuthRedirect(null);
        router.replace(postAuthRedirect as Href);
      } else {
        router.replace("/(tabs)");
      }
    }
  };

  return (
    <CanvasBackground tone="surface" variant="mesh">
      <SafeAreaView style={styles.safe}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            contentContainerStyle={[
              styles.scroll,
              isDesktop && styles.desktopScroll,
            ]}
            keyboardShouldPersistTaps="handled"
          >
            {/* Header */}
            <View style={styles.header}>
              {isDesktop ? (
                <>
                  <View style={styles.brandRow}>
                    <KryptLogo size={34} inked />
                    <Text style={[styles.brandName, { color: colors.primary }]}>
                      KRYPT
                    </Text>
                    <InkBadge label="CREATE ACCOUNT" tone="secondaryFixed" inked />
                  </View>
                  <View style={styles.desktopHeaderRight}>
                    <Text
                      style={[
                        styles.desktopLoginPrompt,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      Already have an account?
                    </Text>
                    <InkButton
                      label="Log In"
                      variant="surface"
                      size="sm"
                      inked
                      onPress={() => router.push("/(auth)/login")}
                    />
                  </View>
                </>
              ) : (
                <>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Go back"
                    onPress={() => router.back()}
                    style={({ pressed }) => [
                      styles.backBtn,
                      { backgroundColor: colors.surfaceContainerLowest },
                      inkShadow("sm", colors.ink),
                      pressed && { transform: [{ scale: 0.95 }] },
                    ]}
                  >
                    <MaterialIcons
                      name="arrow-back"
                      size={20}
                      color={colors.onSurface}
                    />
                  </Pressable>

                  <InkBadge label="STEP 02 / 02" tone="secondaryContainer" inked />
                </>
              )}
            </View>

            <View
              style={
                isDesktop
                  ? [
                      styles.desktopCard,
                      { backgroundColor: colors.surfaceContainerLowest + "EA" },
                      webBlur(14),
                      inkShadow("md", colors.ink),
                    ]
                  : undefined
              }
            >
              {isDesktop ? (
                <View style={styles.stepPillsRow}>
                  <View
                    style={[
                      styles.stepPill,
                      { backgroundColor: colors.surfaceContainerLow },
                    ]}
                  >
                    <MaterialIcons
                      name="check"
                      size={15}
                      color={colors.primary}
                    />
                    <Text
                      style={[
                        styles.stepPillLabel,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      Step 1: Phone & OTP
                    </Text>
                  </View>
                  <MaterialIcons
                    name="chevron-right"
                    size={18}
                    color={colors.outline}
                  />
                  <View
                    style={[
                      styles.stepPill,
                      { backgroundColor: colors.primaryFixed },
                    ]}
                  >
                    <Text
                      style={[styles.stepPillNum, { color: colors.primary }]}
                    >
                      2
                    </Text>
                    <Text
                      style={[styles.stepPillLabel, { color: colors.primary }]}
                    >
                      Step 2: Name & Username
                    </Text>
                  </View>
                </View>
              ) : null}

              {/* Editorial Title */}
              <View style={styles.headingBlock}>
                <Text style={[styles.title, { color: colors.onSurface }]}>
                  {isDesktop ? "Set up your profile" : "Who are you?"}
                </Text>
                <Text
                  style={[styles.subtitle, { color: colors.onSurfaceVariant }]}
                >
                  {isDesktop
                    ? "Pick a name and claim your @handle."
                    : "Choose your display name and a unique @username for your profile."}
                </Text>
              </View>

            {/* Form */}
            <View style={styles.form}>
              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: colors.primary }]}>
                  FULL NAME
                </Text>
                <View
                  style={[
                    styles.inputPill,
                    { backgroundColor: colors.surfaceContainerLowest },
                    inkShadow("sm", colors.ink),
                  ]}
                >
                  <TextInput
                    value={fullName}
                    onChangeText={(t) => {
                      setFullName(t);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="Enter your full name"
                    placeholderTextColor={colors.outline}
                    style={[styles.textInput, { color: colors.onSurface }]}
                  />
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: colors.primary }]}>
                  USERNAME
                </Text>
                <View
                  style={[
                    styles.inputPill,
                    { backgroundColor: colors.surfaceContainerLowest },
                    inkShadow("sm", colors.ink),
                  ]}
                >
                  <Text style={[styles.atSign, { color: colors.primary }]}>
                    @
                  </Text>
                  <TextInput
                    value={username}
                    onChangeText={(t) => {
                      setUsername(t);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="Choose a unique username"
                    placeholderTextColor={colors.outline}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[styles.textInput, { color: colors.onSurface }]}
                  />
                </View>

                <Text
                  style={[
                    styles.availability,
                    {
                      color:
                        errorMsg || authError || usernameAvailable === false
                          ? colors.error
                          : usernameAvailable
                          ? colors.primary
                          : colors.onSurfaceVariant,
                    },
                  ]}
                >
                  {errorMsg ||
                    authError ||
                    (sanitizedUsername.length < 3
                      ? "Enter at least 3 characters to check availability"
                      : usernameAvailable === false
                      ? `✗ @${sanitizedUsername} is already taken`
                      : usernameAvailable === true
                      ? `✓ @${sanitizedUsername} is available`
                      : "Checking availability...")}
                </Text>
              </View>

              <View style={styles.ctaWrap}>
                <InkButton
                  label="Complete Registration →"
                  loading={authLoading}
                  onPress={handleComplete}
                  fullWidth
                  inked
                />
              </View>
            </View>
          </View>

          {/* Footer */}
          <View style={styles.footer}>
            <Text style={[styles.footerText, { color: colors.onSurfaceVariant }]}>
              You can always update your name and bio later in Settings.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      </SafeAreaView>
    </CanvasBackground>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    width: "100%",
    maxWidth: 448,
    alignSelf: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 20,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 30,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  headingBlock: {
    gap: 8,
    marginBottom: 28,
  },
  title: {
    fontFamily: FontFamilies.display,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.64,
  },
  subtitle: {
    fontFamily: FontFamilies.body,
    fontSize: 14,
    lineHeight: 20,
  },
  form: {
    gap: 20,
  },
  fieldGroup: {
    gap: 8,
  },
  label: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.6,
  },
  inputPill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: Radii.full,
    paddingHorizontal: 20,
    paddingVertical: 13,
    gap: 4,
  },
  atSign: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 17,
  },
  textInput: {
    flex: 1,
    fontFamily: FontFamilies.body,
    fontSize: 16,
    padding: 0,
    ...webNoOutline,
  },
  availability: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
    lineHeight: 16,
    paddingHorizontal: 8,
    marginTop: 2,
  },
  ctaWrap: {
    paddingTop: 12,
  },
  footer: {
    paddingTop: 28,
    paddingBottom: 6,
    alignItems: "center",
  },
  footerText: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    textAlign: "center",
  },
  desktopScroll: {
    maxWidth: 1080,
    paddingHorizontal: 36,
    paddingVertical: 28,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  brandName: {
    fontFamily: FontFamilies.display,
    fontSize: 20,
    letterSpacing: -0.4,
  },
  desktopHeaderRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  desktopLoginPrompt: {
    fontFamily: FontFamilies.body,
    fontSize: 14,
  },
  desktopCard: {
    width: "100%",
    maxWidth: 540,
    alignSelf: "center",
    borderRadius: 28,
    padding: 34,
    gap: 8,
  },
  stepPillsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    flexWrap: "wrap",
    marginBottom: 8,
  },
  stepPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radii.full,
  },
  stepPillNum: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
  },
  stepPillLabel: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
  },
});
