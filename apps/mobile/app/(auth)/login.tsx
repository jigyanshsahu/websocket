import React, { useState } from "react";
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
import { CountryCodePicker } from "../../components/CountryCodePicker";
import { InkBadge } from "../../components/InkBadge";
import { InkButton } from "../../components/InkButton";
import { InkModal } from "../../components/InkModal";
import { KryptLogo } from "../../components/KryptLogo";
import { OtpInput } from "../../components/OtpInput";
import { FontFamilies, inkShadow, Radii, webBlur, webNoOutline } from "../../constants/theme";
import { useResponsiveLayout } from "../../hooks/useResponsiveLayout";
import { useAppStore, useThemeColors } from "../../store/useAppStore";

export default function LoginScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const { isDesktop } = useResponsiveLayout();

  const authDraft = useAppStore((s) => s.authDraft);
  const setAuthMethod = useAppStore((s) => s.setAuthMethod);
  const setAuthCountry = useAppStore((s) => s.setAuthCountry);
  const setAuthPhone = useAppStore((s) => s.setAuthPhone);
  const setAuthEmail = useAppStore((s) => s.setAuthEmail);
  const setAuthOtp = useAppStore((s) => s.setAuthOtp);
  const authLoading = useAppStore((s) => s.authLoading);
  const authError = useAppStore((s) => s.authError);
  const demoOtpHint = useAppStore((s) => s.demoOtpHint);
  const requestOtp = useAppStore((s) => s.requestOtp);
  const loginWithOtp = useAppStore((s) => s.loginWithOtp);
  const clearAuthFeedback = useAppStore((s) => s.clearAuthFeedback);

  const isEmail = authDraft.authMethod === "email";
  const [phoneInput, setPhoneInput] = useState(authDraft.phoneNumber || "");
  const [emailInput, setEmailInput] = useState(authDraft.email || "");
  const [resent, setResent] = useState(false);
  const [legalDoc, setLegalDoc] = useState<"terms" | "privacy" | null>(null);

  const handlePhoneChange = (text: string) => {
    setPhoneInput(text);
    setAuthPhone(text);
    if (authError) clearAuthFeedback();
  };

  const handleEmailChange = (text: string) => {
    setEmailInput(text);
    setAuthEmail(text);
    if (authError) clearAuthFeedback();
  };

  const handleRequestCode = async () => {
    const target = isEmail ? emailInput : phoneInput;
    if (isEmail) setAuthEmail(emailInput);
    else setAuthPhone(phoneInput);
    const ok = await requestOtp("login", target);
    if (ok) {
      setResent(true);
      setTimeout(() => setResent(false), 3000);
    }
  };

  const handleAutoFillDemoOtp = () => {
    if (!demoOtpHint) return;
    setAuthOtp(demoOtpHint.split("").slice(0, 6));
  };

  const handleContinue = async () => {
    const target = isEmail ? emailInput : phoneInput;
    const ok = await loginWithOtp(target, authDraft.otp);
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

  const formContent = (
    <>
      {/* Editorial Title */}
      <View style={styles.headingBlock}>
        <Text style={[styles.title, { color: colors.onSurface }]}>
          {isDesktop
            ? isEmail
              ? "Verify your email"
              : "Verify your number"
            : "Welcome back."}
        </Text>
        <Text
          style={[styles.subtitle, { color: colors.onSurfaceVariant }]}
        >
          {isEmail
            ? "We’ll send a 6-digit login code to your email."
            : "We’ll text a one-time code to your phone."}
        </Text>
      </View>

      {/* Channel Switcher */}
      <View
        style={{
          flexDirection: "row",
          gap: 6,
          padding: 4,
          borderRadius: Radii.xl,
          borderWidth: 2,
          borderColor: colors.ink,
          backgroundColor: colors.surfaceContainerLow,
        }}
      >
        {(["email", "phone"] as const).map((mode) => {
          const active = authDraft.authMethod === mode;
          return (
            <Pressable
              key={mode}
              onPress={() => {
                clearAuthFeedback();
                setAuthMethod(mode);
              }}
              style={{
                flex: 1,
                paddingVertical: 9,
                borderRadius: Radii.lg,
                alignItems: "center",
                backgroundColor: active ? colors.primary : "transparent",
              }}
            >
              <Text
                style={{
                  fontFamily: FontFamilies.heading,
                  fontSize: 12,
                  color: active ? colors.onPrimary : colors.onSurfaceVariant,
                }}
              >
                {mode === "email" ? "Email OTP" : "Phone OTP"}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Email or Phone Number Input */}
      <View style={styles.fieldGroup}>
        <Text style={[styles.label, { color: colors.primary }]}>
          {isEmail ? "EMAIL ADDRESS" : "PHONE NUMBER"}
        </Text>
        {isEmail ? (
          <View
            style={[
              styles.phonePill,
              { backgroundColor: colors.surfaceContainerLowest },
              inkShadow("sm", colors.ink),
            ]}
          >
            <TextInput
              value={emailInput}
              onChangeText={handleEmailChange}
              placeholder="you@example.com"
              placeholderTextColor={colors.outline}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              style={[styles.phoneInput, { color: colors.onSurface, paddingHorizontal: 14 }]}
            />
          </View>
        ) : (
        <View
          style={[
            styles.phonePill,
            { backgroundColor: colors.surfaceContainerLowest },
            inkShadow("sm", colors.ink),
          ]}
        >
          <CountryCodePicker
            selected={authDraft.country}
            onSelect={setAuthCountry}
          />
          <View
            style={[
              styles.divider,
              { backgroundColor: colors.outlineVariant },
            ]}
          />
          <TextInput
            value={phoneInput}
            onChangeText={handlePhoneChange}
            placeholder="Enter your phone number"
            placeholderTextColor={colors.outline}
            keyboardType="phone-pad"
            style={[styles.phoneInput, { color: colors.onSurface }]}
          />
        </View>
        )}
      </View>

      {/* OTP Verification Section */}
      <View style={styles.fieldGroup}>
        <View style={styles.otpHeader}>
          <Text style={[styles.label, { color: colors.primary }]}>
            VERIFICATION CODE
          </Text>
          <Pressable onPress={handleRequestCode} disabled={authLoading}>
            <Text style={[styles.resend, { color: colors.secondary }]}>
              {resent
                ? "CODE SENT"
                : demoOtpHint
                ? "RESEND CODE"
                : "SEND CODE"}
            </Text>
          </Pressable>
        </View>

        <OtpInput values={authDraft.otp} onChange={setAuthOtp} />

        {demoOtpHint ? (
          <Pressable
            onPress={handleAutoFillDemoOtp}
            style={[
              styles.demoHintPill,
              { backgroundColor: colors.primaryFixed },
            ]}
          >
            <Text
              style={[
                styles.demoHintText,
                { color: colors.onPrimaryFixed },
              ]}
            >
              Demo OTP: {demoOtpHint} (Tap to fill)
            </Text>
          </Pressable>
        ) : null}

        {authError ? (
          <View
            style={[
              styles.errorPill,
              { backgroundColor: colors.errorContainer },
            ]}
          >
            <Text
              style={[
                styles.errorText,
                { color: colors.onErrorContainer },
              ]}
            >
              {authError}
            </Text>
          </View>
        ) : (
          <Text
            style={[styles.helper, { color: colors.onSurfaceVariant }]}
          >
            {resent
              ? "Enter the 6-digit code sent to your phone."
              : "Tap SEND CODE to receive your 6-digit login code."}
          </Text>
        )}
      </View>

      {/* Continue CTA */}
      <View style={styles.ctaWrap}>
        <InkButton
          label="Continue"
          loading={authLoading}
          onPress={handleContinue}
          fullWidth
          inked
          rightIcon={
            <MaterialIcons
              name="arrow-forward"
              size={20}
              color={colors.onPrimary}
            />
          }
        />
      </View>

      <Pressable
        onPress={() => router.push("/(auth)/register-step-1")}
        style={styles.switchAuth}
      >
        <Text
          style={[styles.switchText, { color: colors.onSurfaceVariant }]}
        >
          New here?{" "}
          <Text style={[styles.switchLink, { color: colors.primary }]}>
            Create account
          </Text>
        </Text>
      </Pressable>
    </>
  );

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
            {isDesktop ? (
              <View style={styles.desktopContainer}>
                <View style={styles.headerPills}>
                  <Pressable
                    onPress={() => router.push("/")}
                    style={styles.brandRow}
                  >
                    <KryptLogo size={34} inked />
                    <Text style={[styles.brandName, { color: colors.primary }]}>
                      KRYPT
                    </Text>
                  </Pressable>
                  <InkBadge label="● LOG IN" tone="secondaryFixed" inked />
                </View>

                <View style={styles.desktopSplit}>
                  <View style={styles.desktopLeft}>
                    <InkBadge
                      label="Instant Comic Messaging"
                      tone="primaryFixed"
                      inked
                      uppercase={false}
                    />
                    <Text
                      style={[
                        styles.desktopHeroTitle,
                        { color: colors.onSurface },
                      ]}
                    >
                      Jump back{"\n"}into the{" "}
                      <Text style={{ color: colors.primaryContainer }}>
                        chat.
                      </Text>
                    </Text>
                    <Text
                      style={[
                        styles.desktopHeroSub,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      Enter your phone number and 6-digit code to unlock your
                      encrypted threads, stickers, and live calls.
                    </Text>

                    <View
                      style={[
                        styles.showcaseCard,
                        { backgroundColor: colors.surfaceContainerLowest },
                        inkShadow("md", colors.ink),
                      ]}
                    >
                      <View style={styles.showcasePills}>
                        <InkBadge
                          label="HEY BESTIE! 👋"
                          tone="primaryFixed"
                          inked
                        />
                        <InkBadge
                          label="OTP IS ON THE WAY!"
                          tone="secondaryContainer"
                          inked
                        />
                      </View>
                      <View style={styles.showcaseFooter}>
                        <Text
                          style={[
                            styles.showcaseStat,
                            { color: colors.onSurface },
                          ]}
                        >
                          ♥ 14k+ active rooms
                        </Text>
                        <InkBadge label="Live now" tone="primaryFixed" />
                      </View>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.desktopFormCard,
                      { backgroundColor: colors.surfaceContainerLowest + "EA" },
                      webBlur(14),
                      inkShadow("md", colors.ink),
                    ]}
                  >
                    {formContent}
                  </View>
                </View>

                {/* Footer */}
                <View style={styles.footer}>
                  <Text
                    style={[styles.footerText, { color: colors.onSurfaceVariant }]}
                  >
                    By continuing, you agree to our{" "}
                    <Text
                      onPress={() => setLegalDoc("terms")}
                      style={[styles.footerLink, { color: colors.primary }]}
                    >
                      Terms
                    </Text>{" "}
                    and{" "}
                    <Text
                      onPress={() => setLegalDoc("privacy")}
                      style={[styles.footerLink, { color: colors.primary }]}
                    >
                      Privacy Policy
                    </Text>
                    .
                  </Text>
                </View>
              </View>
            ) : (
              <>
                <View style={styles.topGroup}>
                  {/* Top Playful Header */}
                  <View style={styles.headerPills}>
                    <View style={styles.brandRow}>
                      <KryptLogo size={34} inked />
                      <Text
                        style={[styles.brandName, { color: colors.onSurface }]}
                      >
                        KRYPT
                      </Text>
                    </View>
                    <InkBadge label="Log In" tone="secondaryFixed" inked />
                  </View>
                  {formContent}
                </View>

                {/* Footer */}
                <View style={styles.footer}>
                  <Text
                    style={[styles.footerText, { color: colors.onSurfaceVariant }]}
                  >
                    By continuing, you agree to our{" "}
                    <Text
                      onPress={() => setLegalDoc("terms")}
                      style={[styles.footerLink, { color: colors.primary }]}
                    >
                      Terms
                    </Text>{" "}
                    and{" "}
                    <Text
                      onPress={() => setLegalDoc("privacy")}
                      style={[styles.footerLink, { color: colors.primary }]}
                    >
                      Privacy Policy
                    </Text>
                    .
                  </Text>
                </View>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>

        <InkModal
          visible={legalDoc !== null}
          title={legalDoc === "terms" ? "Terms of Service" : "Privacy Policy"}
          badge="KRYPT"
          onClose={() => setLegalDoc(null)}
        >
          <Text style={[styles.modalBody, { color: colors.onSurfaceVariant }]}>
            {legalDoc === "terms"
              ? "KRYPT provides private 1-to-1 messaging. Be respectful, keep your account secure, and never share private encryption keys."
              : "Your 1-to-1 messages are designed for end-to-end encryption. Minimal metadata is kept only for delivery and active session management."}
          </Text>
          <InkButton
            label="Got it"
            size="md"
            onPress={() => setLegalDoc(null)}
            fullWidth
          />
        </InkModal>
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
    paddingVertical: 28,
  },
  topGroup: {
    gap: 24,
  },
  headerPills: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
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
  headingBlock: {
    gap: 8,
    marginTop: 8,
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
    maxWidth: 300,
  },
  fieldGroup: {
    gap: 8,
  },
  label: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.5,
  },
  phonePill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: Radii.full,
  },
  divider: {
    width: 1,
    height: 24,
  },
  phoneInput: {
    flex: 1,
    fontFamily: FontFamilies.body,
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    ...webNoOutline,
  },
  otpHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  resend: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.4,
  },
  helper: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  ctaWrap: {
    paddingTop: 6,
  },
  switchAuth: {
    alignItems: "center",
  },
  switchText: {
    fontFamily: FontFamilies.body,
    fontSize: 14,
  },
  switchLink: {
    fontFamily: FontFamilies.heading,
    textDecorationLine: "underline",
  },
  footer: {
    paddingTop: 28,
    alignItems: "center",
  },
  footerText: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  footerLink: {
    fontFamily: FontFamilies.bodyBold,
    textDecorationLine: "underline",
  },
  modalBody: {
    fontFamily: FontFamilies.body,
    fontSize: 14,
    lineHeight: 20,
  },
  demoHintPill: {
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.full,
    marginTop: 4,
  },
  demoHintText: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
  },
  errorPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.lg,
    marginTop: 4,
  },
  errorText: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 12,
    lineHeight: 16,
  },
  desktopScroll: {
    maxWidth: 1120,
    paddingHorizontal: 36,
    paddingVertical: 28,
  },
  desktopContainer: {
    flex: 1,
    justifyContent: "space-between",
    gap: 32,
  },
  desktopSplit: {
    flexDirection: "row",
    alignItems: "center",
    gap: 48,
    flexWrap: "wrap",
  },
  desktopLeft: {
    flex: 1,
    minWidth: 320,
    alignItems: "flex-start",
    gap: 16,
  },
  desktopHeroTitle: {
    fontFamily: FontFamilies.display,
    fontSize: 46,
    lineHeight: 52,
    letterSpacing: -0.9,
  },
  desktopHeroSub: {
    fontFamily: FontFamilies.body,
    fontSize: 16,
    lineHeight: 24,
    maxWidth: 440,
  },
  showcaseCard: {
    width: "100%",
    maxWidth: 420,
    borderRadius: Radii.xxl,
    padding: 20,
    gap: 18,
    marginTop: 8,
  },
  showcasePills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  showcaseFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  showcaseStat: {
    fontFamily: FontFamilies.heading,
    fontSize: 13,
  },
  desktopFormCard: {
    flex: 1,
    minWidth: 340,
    maxWidth: 480,
    borderRadius: 28,
    padding: 32,
    gap: 18,
  },
});
