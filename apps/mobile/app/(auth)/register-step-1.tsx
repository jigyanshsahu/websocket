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
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { MaterialIcons } from "@expo/vector-icons";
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

export default function RegisterStep1Screen() {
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
  const verifyRegisterStep1 = useAppStore((s) => s.verifyRegisterStep1);
  const clearAuthFeedback = useAppStore((s) => s.clearAuthFeedback);

  const isEmail = authDraft.authMethod === "email";
  const [phoneInput, setPhoneInput] = useState(authDraft.phoneNumber || "");
  const [emailInput, setEmailInput] = useState(authDraft.email || "");
  const [otp, setOtp] = useState<string[]>(
    authDraft.otp.some(Boolean) ? authDraft.otp : ["", "", "", "", "", ""]
  );
  const [codeSent, setCodeSent] = useState(false);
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

  const handleOtpChange = (next: string[]) => {
    setOtp(next);
    setAuthOtp(next);
    if (authError) clearAuthFeedback();
  };

  const handleRequestCode = async () => {
    const target = isEmail ? emailInput : phoneInput;
    if (isEmail) setAuthEmail(emailInput);
    else setAuthPhone(phoneInput);
    const ok = await requestOtp("register", target);
    if (ok) {
      setCodeSent(true);
      setTimeout(() => setCodeSent(false), 2500);
    }
  };

  const handleAutoFillDemoOtp = () => {
    if (!demoOtpHint) return;
    handleOtpChange(demoOtpHint.split("").slice(0, 6));
  };

  const handleNext = async () => {
    const target = isEmail ? emailInput : phoneInput;
    const ok = await verifyRegisterStep1(target, otp);
    if (ok) {
      router.push("/(auth)/register-step-2");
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
              <View style={styles.brandRow}>
                <KryptLogo size={34} inked />
                <Text
                  style={[
                    styles.brandName,
                    { color: isDesktop ? colors.primary : colors.onSurface },
                  ]}
                >
                  KRYPT
                </Text>
                {isDesktop ? (
                  <InkBadge
                    label="CREATE ACCOUNT"
                    tone="secondaryFixed"
                    inked
                  />
                ) : null}
              </View>
              {isDesktop ? (
                <View style={styles.desktopHeaderRight}>
                  <Text
                    style={[
                      styles.loginPrompt,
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
              ) : (
                <InkBadge
                  label="STEP 01 / 02"
                  tone="secondaryContainer"
                  inked
                />
              )}
            </View>

            <View
              style={[
                styles.body,
                isDesktop && [
                  styles.desktopCard,
                  { backgroundColor: colors.surfaceContainerLowest + "EA" },
                  webBlur(14),
                  inkShadow("md", colors.ink),
                ],
              ]}
            >
              {isDesktop ? (
                <View style={styles.stepPillsRow}>
                  <View
                    style={[
                      styles.stepPill,
                      { backgroundColor: colors.primaryFixed },
                    ]}
                  >
                    <Text
                      style={[styles.stepPillNum, { color: colors.primary }]}
                    >
                      1
                    </Text>
                    <Text
                      style={[styles.stepPillLabel, { color: colors.primary }]}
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
                      { backgroundColor: colors.surfaceContainerLow },
                    ]}
                  >
                    <Text
                      style={[
                        styles.stepPillLabel,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      Step 2: Name & Username
                    </Text>
                  </View>
                </View>
              ) : null}
              {/* Heading */}
            <View style={styles.headingBlock}>
              <Text style={[styles.title, { color: colors.onSurface }]}>
                Create account.
              </Text>
              <Text
                style={[styles.subtitle, { color: colors.onSurfaceVariant }]}
              >
                {isEmail
                  ? "Enter your email address and verification code to get started."
                  : "Enter your phone number and verification code to get started."}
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

            {/* Email or Phone Number */}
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
                    styles.inkDivider,
                    { backgroundColor: colors.onSurface },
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

            {/* Verification Code */}
            <View style={styles.fieldGroup}>
              <View style={styles.otpHeader}>
                <Text style={[styles.label, { color: colors.onSurface }]}>
                  VERIFICATION CODE
                </Text>
                <Pressable onPress={handleRequestCode} disabled={authLoading}>
                  <Text
                    style={[
                      styles.resend,
                      { color: colors.tertiaryContainer },
                    ]}
                  >
                    {codeSent
                      ? "CODE SENT!"
                      : demoOtpHint
                      ? "RESEND CODE"
                      : "SEND CODE"}
                  </Text>
                </Pressable>
              </View>

              <OtpInput values={otp} onChange={handleOtpChange} />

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
                  {codeSent
                    ? "Enter the 6-digit verification code sent to your phone."
                    : "Tap SEND CODE to receive your 6-digit verification code."}
                </Text>
              )}
            </View>

            {/* CTA */}
            <View style={styles.ctaWrap}>
              <InkButton
                label="Next: Profile Details →"
                loading={authLoading}
                onPress={handleNext}
                fullWidth
                inked
              />
            </View>

            {/* Login Prompt & Footer */}
            <View style={styles.footerBlock}>
              <Pressable onPress={() => router.push("/(auth)/login")}>
                <Text
                  style={[
                    styles.loginPrompt,
                    { color: colors.onSurfaceVariant },
                  ]}
                >
                  Already have an account?{" "}
                  <Text style={[styles.loginLink, { color: colors.primary }]}>
                    Log in
                  </Text>
                </Text>
              </Pressable>

              <Text style={[styles.terms, { color: colors.outline }]}>
                By continuing, you agree to our{" "}
                <Text
                  onPress={() => setLegalDoc("terms")}
                  style={[
                    styles.termsLink,
                    { color: colors.onSurfaceVariant },
                  ]}
                >
                  Terms
                </Text>{" "}
                and{" "}
                <Text
                  onPress={() => setLegalDoc("privacy")}
                  style={[
                    styles.termsLink,
                    { color: colors.onSurfaceVariant },
                  ]}
                >
                  Privacy Policy
                </Text>
                .
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <InkModal
        visible={legalDoc !== null}
        title={legalDoc === "terms" ? "Terms of Service" : "Privacy Policy"}
        badge="STEP 01 / 02"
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
    paddingHorizontal: 18,
    paddingVertical: 18,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 4,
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
  body: {
    flex: 1,
    justifyContent: "center",
    gap: 20,
    paddingVertical: 20,
  },
  headingBlock: {
    gap: 8,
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
  fieldGroup: {
    gap: 8,
  },
  label: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.24,
  },
  phonePill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: Radii.full,
  },
  inkDivider: {
    width: 2,
    height: 24,
  },
  phoneInput: {
    flex: 1,
    fontFamily: FontFamilies.body,
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
    ...webNoOutline,
  },
  otpHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  resend: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
    lineHeight: 16,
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
  footerBlock: {
    alignItems: "center",
    gap: 14,
    paddingTop: 6,
  },
  loginPrompt: {
    fontFamily: FontFamilies.body,
    fontSize: 14,
  },
  loginLink: {
    fontFamily: FontFamilies.heading,
  },
  terms: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    textAlign: "center",
  },
  termsLink: {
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
    maxWidth: 1080,
    paddingHorizontal: 36,
    paddingVertical: 28,
    justifyContent: "space-between",
  },
  desktopHeaderRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  desktopCard: {
    flex: 0,
    width: "100%",
    maxWidth: 540,
    alignSelf: "center",
    borderRadius: 28,
    padding: 34,
    marginVertical: 24,
  },
  stepPillsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    flexWrap: "wrap",
    marginBottom: 4,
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
