"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Mail,
  Smartphone,
  UserPlus,
  XCircle,
} from "lucide-react";
import {
  InkBadge,
  InkButton,
  InkModal,
  KryptLogo,
  OtpDigits,
} from "../../components/InkPrimitives";
import { COUNTRY_CODES } from "../../constants/mockData";
import { apiService } from "../../services/api";
import {
  resolvePostAuthDestination,
  sanitizeInternalRedirect,
} from "../../services/authRedirect";
import { useAppStore } from "../../store/useAppStore";

export default function RegisterPage() {
  const router = useRouter();
  const authDraft = useAppStore((s) => s.authDraft);
  const authLoading = useAppStore((s) => s.authLoading);
  const authError = useAppStore((s) => s.authError);
  const demoOtpHint = useAppStore((s) => s.demoOtpHint);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const pendingConnectUsername = useAppStore(
    (s) => s.pendingConnectUsername
  );
  const postAuthRedirect = useAppStore((s) => s.postAuthRedirect);
  const setPostAuthRedirect = useAppStore((s) => s.setPostAuthRedirect);

  const setAuthMethod = useAppStore((s) => s.setAuthMethod);
  const setAuthCountry = useAppStore((s) => s.setAuthCountry);
  const setAuthPhone = useAppStore((s) => s.setAuthPhone);
  const setAuthEmail = useAppStore((s) => s.setAuthEmail);
  const setAuthOtp = useAppStore((s) => s.setAuthOtp);
  const clearAuthFeedback = useAppStore((s) => s.clearAuthFeedback);
  const requestOtp = useAppStore((s) => s.requestOtp);
  const verifyRegisterStep1 = useAppStore((s) => s.verifyRegisterStep1);
  const completeRegistration = useAppStore((s) => s.completeRegistration);

  const [step, setStep] = useState<"contact" | "otp" | "profile">("contact");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [legalDoc, setLegalDoc] = useState<"terms" | "privacy" | null>(null);
  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available?: boolean;
    reason?: string;
  }>({ checking: false });

  useEffect(() => {
    clearAuthFeedback();
    if (typeof window !== "undefined") {
      const nextParam = sanitizeInternalRedirect(
        new URLSearchParams(window.location.search).get("next")
      );
      if (nextParam) {
        setPostAuthRedirect(nextParam);
      }
    }
  }, [clearAuthFeedback, setPostAuthRedirect]);

  useEffect(() => {
    if (isAuthenticated) {
      const dest = resolvePostAuthDestination({
        pendingConnectUsername,
        postAuthRedirect,
      });
      if (postAuthRedirect) setPostAuthRedirect(null);
      router.replace(dest);
    }
  }, [
    isAuthenticated,
    pendingConnectUsername,
    postAuthRedirect,
    setPostAuthRedirect,
    router,
  ]);

  useEffect(() => {
    const clean = username.trim().replace(/^@/, "");
    if (clean.length < 3) {
      setUsernameStatus({ checking: false });
      return;
    }
    let active = true;
    setUsernameStatus({ checking: true });
    const timer = setTimeout(() => {
      void apiService
        .checkUsername(clean)
        .then((res) => {
          if (active) {
            setUsernameStatus({
              checking: false,
              available: res.available,
              reason: res.reason,
            });
          }
        })
        .catch(() => {
          if (active) setUsernameStatus({ checking: false });
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [username]);

  const isEmail = authDraft.authMethod === "email";
  const targetDisplay = isEmail
    ? authDraft.email.trim()
    : `${authDraft.country.code} ${authDraft.phoneNumber}`;

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await requestOtp("register");
    if (ok) setStep("otp");
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await verifyRegisterStep1();
    if (ok) setStep("profile");
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await completeRegistration(
      fullName.trim(),
      username.trim().replace(/^@/, "")
    );
    if (ok) {
      const dest = resolvePostAuthDestination({
        pendingConnectUsername,
        postAuthRedirect,
      });
      if (postAuthRedirect) setPostAuthRedirect(null);
      router.replace(dest);
    }
  };

  const badgeLabel = step === "profile" ? "STEP 2 OF 2" : "STEP 1 OF 2";
  const step1Done = step === "profile";

  return (
    <div className="min-h-dvh stitch-landing-bg flex flex-col justify-between px-4 sm:px-8 py-5">
      <header className="w-full max-w-7xl mx-auto flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/">
            <KryptLogo size="sm" inked={false} />
          </Link>
          <span className="bg-[var(--ink-secondary-fixed)] text-[var(--ink-on-secondary-fixed)] font-display font-bold text-[11px] px-3 py-1 rounded-full stitch-comic-sm">
            CREATE ACCOUNT
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-[var(--ink-on-surface-variant)] hidden sm:inline">
            Already have an account?
          </span>
          <Link
            href="/login"
            className="font-display font-bold text-xs text-[var(--ink-primary)] bg-[var(--ink-surface-lowest)] hover:bg-[var(--ink-surface-container)] px-4 py-2 rounded-full stitch-comic-sm transition-colors"
          >
            Log In
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center py-8">
        <div className="w-full max-w-xl bg-[var(--ink-surface-lowest)] rounded-2xl p-6 sm:p-10 stitch-comic-lg flex flex-col gap-6">
          {/* Stitch 2-Step Progress Pill Bar */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div
              className={`flex items-center gap-2 flex-1 rounded-full px-3 sm:px-4 py-2.5 min-w-0 ${
                !step1Done
                  ? "bg-[var(--ink-primary-fixed)]"
                  : "bg-[var(--ink-surface-low)]"
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full font-display font-bold text-[11px] flex items-center justify-center shrink-0 ${
                  step1Done
                    ? "bg-[var(--ink-primary-fixed)] text-[var(--ink-on-primary-fixed)]"
                    : "bg-[var(--ink-primary-container)] text-white"
                }`}
              >
                {step1Done ? "✓" : "1"}
              </span>
              <span
                className={`font-display font-bold text-xs truncate ${
                  !step1Done
                    ? "text-[var(--ink-on-primary-fixed)]"
                    : "text-[var(--ink-on-surface-variant)]"
                }`}
              >
                Step 1: Verify OTP
              </span>
            </div>

            <span className="text-[var(--ink-outline)] text-sm shrink-0">›</span>

            <div
              className={`flex items-center gap-2 flex-1 rounded-full px-3 sm:px-4 py-2.5 min-w-0 ${
                step1Done
                  ? "bg-[var(--ink-primary-fixed)]"
                  : "bg-[var(--ink-surface-low)]"
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full font-display font-bold text-[11px] flex items-center justify-center shrink-0 ${
                  step1Done
                    ? "bg-[var(--ink-primary-container)] text-white"
                    : "bg-[var(--ink-surface-high)] text-[var(--ink-on-surface-variant)]"
                }`}
              >
                2
              </span>
              <span
                className={`font-display font-bold text-xs truncate ${
                  step1Done
                    ? "text-[var(--ink-on-primary-fixed)]"
                    : "text-[var(--ink-on-surface-variant)]"
                }`}
              >
                Step 2: Name &amp; Username
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-6">
            <div>
              <h1 className="font-display text-2xl sm:text-[28px] font-bold tracking-[-0.01em] text-[var(--ink-on-surface)]">
                {step === "contact"
                  ? "Create your account"
                  : step === "otp"
                  ? isEmail
                    ? "Verify email code"
                    : "Verify phone number"
                  : "Set up your profile"}
              </h1>
              <p className="text-sm text-[var(--ink-on-surface-variant)] mt-1">
                {step === "contact"
                  ? "Verify via Email or Phone to generate your encrypted keys."
                  : step === "otp"
                  ? `Sent 6-digit OTP to ${targetDisplay}`
                  : "Pick a name and claim your @handle."}
              </p>
            </div>

            {step === "contact" ? (
              <form onSubmit={handleRequestOtp} className="flex flex-col gap-4">
                <div
                  className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl ink-border"
                  style={{ background: "var(--ink-surface-low)" }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      clearAuthFeedback();
                      setAuthMethod("email");
                    }}
                    className="flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-colors"
                    style={
                      isEmail
                        ? { background: "var(--grad-primary)", color: "var(--ink-on-primary)" }
                        : undefined
                    }
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Email OTP
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearAuthFeedback();
                      setAuthMethod("phone");
                    }}
                    className="flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-colors"
                    style={
                      !isEmail
                        ? { background: "var(--grad-primary)", color: "var(--ink-on-primary)" }
                        : undefined
                    }
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    Phone OTP
                  </button>
                </div>

                {isEmail ? (
                  <div>
                    <label className="block text-xs font-display font-bold text-[var(--ink-primary)] mb-1.5">
                      Email address
                    </label>
                    <input
                      type="email"
                      value={authDraft.email}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder="you@example.com"
                      autoFocus
                      className="w-full rounded-xl ink-border ink-shadow-sm px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary)]"
                      style={{ background: "var(--ink-surface-lowest)" }}
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-display font-bold text-[var(--ink-primary)] mb-1.5">
                      Phone number
                    </label>
                    <div className="flex gap-2">
                      <select
                        value={`${authDraft.country.code}|${authDraft.country.country}`}
                        onChange={(e) => {
                          const [code, country] = e.target.value.split("|");
                          const match = COUNTRY_CODES.find(
                            (c) => c.code === code && c.country === country
                          );
                          if (match) setAuthCountry(match);
                        }}
                        className="rounded-xl ink-border ink-shadow-sm px-2.5 py-2.5 text-sm font-bold bg-[var(--ink-surface-lowest)]"
                      >
                        {COUNTRY_CODES.map((c) => (
                          <option
                            key={`${c.code}-${c.country}`}
                            value={`${c.code}|${c.country}`}
                          >
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="tel"
                        value={authDraft.phoneNumber}
                        onChange={(e) => setAuthPhone(e.target.value)}
                        placeholder="Phone number"
                        autoFocus
                        className="flex-1 rounded-xl ink-border ink-shadow-sm px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary)]"
                        style={{ background: "var(--ink-surface-lowest)" }}
                      />
                    </div>
                  </div>
                )}

                {authError ? (
                  <p className="text-xs font-bold text-[var(--ink-error)]">
                    {authError}
                  </p>
                ) : null}

                <InkButton
                  type="submit"
                  variant="primary"
                  size="lg"
                  loading={authLoading}
                  disabled={
                    isEmail
                      ? !authDraft.email.trim().includes("@")
                      : !authDraft.phoneNumber.trim()
                  }
                  className="w-full"
                >
                  Send Verification Code
                  <ArrowRight className="h-4 w-4" />
                </InkButton>
              </form>
            ) : step === "otp" ? (
              <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
                {demoOtpHint ? (
                  <button
                    type="button"
                    onClick={() =>
                      setAuthOtp(demoOtpHint.replace(/\D/g, "").slice(0, 6).split(""))
                    }
                    className="rounded-xl ink-border px-3 py-2 text-xs font-extrabold text-center whitespace-nowrap cursor-pointer"
                    style={{
                      background: "var(--ink-primary-fixed)",
                      color: "var(--ink-on-primary-fixed)",
                    }}
                  >
                    Demo OTP: {demoOtpHint} (fill)
                  </button>
                ) : null}

                <OtpDigits
                  value={authDraft.otp}
                  onChange={setAuthOtp}
                  disabled={authLoading}
                />

                {authError ? (
                  <p className="text-xs font-bold text-[var(--ink-error)] text-center">
                    {authError}
                  </p>
                ) : null}

                <InkButton
                  type="submit"
                  variant="primary"
                  size="lg"
                  loading={authLoading}
                  disabled={authDraft.otp.join("").length !== 6}
                  className="w-full"
                >
                  Verify Code
                  <ArrowRight className="h-4 w-4" />
                </InkButton>

                <button
                  type="button"
                  onClick={() => {
                    clearAuthFeedback();
                    setStep("contact");
                  }}
                  className="inline-flex items-center justify-center gap-1 text-xs font-bold opacity-75 hover:opacity-100 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Change {isEmail ? "email address" : "phone number"}
                </button>
              </form>
            ) : (
              <form onSubmit={handleFinish} className="flex flex-col gap-4">
                <div>
                  <label className="block text-xs font-display font-bold text-[var(--ink-primary)] mb-1">
                    Full name
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Rivera"
                    autoFocus
                    className="w-full rounded-xl ink-border ink-shadow-sm px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary)]"
                    style={{ background: "var(--ink-surface-lowest)" }}
                  />
                </div>

                <div>
                  <label className="block text-xs font-display font-bold text-[var(--ink-primary)] mb-1">
                    Username
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="alex_r"
                    className="w-full rounded-xl ink-border ink-shadow-sm px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary)]"
                    style={{ background: "var(--ink-surface-lowest)" }}
                  />
                  {username.trim().length >= 3 ? (
                    <div className="mt-1 flex items-center gap-1 text-xs font-bold">
                      {usernameStatus.checking ? (
                        <span className="opacity-70">Checking availability…</span>
                      ) : usernameStatus.available ? (
                        <span className="text-green-700 dark:text-green-400 flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Username available
                        </span>
                      ) : usernameStatus.available === false ? (
                        <span className="text-[var(--ink-error)] flex items-center gap-1">
                          <XCircle className="h-3.5 w-3.5" />
                          {usernameStatus.reason || "Already taken"}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {authError ? (
                  <p className="text-xs font-bold text-[var(--ink-error)]">
                    {authError}
                  </p>
                ) : null}

                <InkButton
                  type="submit"
                  variant="primary"
                  size="lg"
                  loading={authLoading}
                  disabled={
                    fullName.trim().length < 2 ||
                    username.trim().replace(/^@/, "").length < 3 ||
                    usernameStatus.available === false
                  }
                  className="w-full"
                >
                  <UserPlus className="h-4 w-4" />
                  Complete Registration
                </InkButton>
              </form>
            )}

            <p className="text-[11px] text-center opacity-70">
              By creating an account, you agree to our{" "}
              <button
                type="button"
                onClick={() => setLegalDoc("terms")}
                className="font-bold text-[var(--ink-primary)] underline cursor-pointer"
              >
                Terms
              </button>{" "}
              and{" "}
              <button
                type="button"
                onClick={() => setLegalDoc("privacy")}
                className="font-bold text-[var(--ink-primary)] underline cursor-pointer"
              >
                Privacy Policy
              </button>
              .
            </p>
          </div>
        </div>
      </main>

      <div className="text-center text-[11px] font-semibold opacity-60">
        KRYPT Zero-Knowledge Chat • {badgeLabel}
      </div>

      <InkModal
        open={Boolean(legalDoc)}
        onClose={() => setLegalDoc(null)}
        title={legalDoc === "terms" ? "KRYPT Terms of Use" : "KRYPT Privacy Policy"}
        subtitle="Zero-knowledge architecture & local device encryption"
        maxWidth="max-w-md"
      >
        <div className="text-xs leading-relaxed space-y-2.5 opacity-85">
          {legalDoc === "terms" ? (
            <>
              <p>
                KRYPT provides end-to-end encrypted messaging using client-side
                X25519, Ed25519, and XChaCha20-Poly1305 keys. You are solely
                responsible for safeguarding your Recovery PIN.
              </p>
              <p>
                Automated spam, abuse, or unauthorized harassment violates
                service terms and may result in session termination.
              </p>
            </>
          ) : (
            <>
              <p>
                Your private keys never leave your browser in plaintext.
                Optional multi-device Key Backups are encrypted locally with
                PBKDF2-SHA256 before upload.
              </p>
              <p>
                Offline history is stored locally inside your browser&apos;s
                IndexedDB and cleared cleanly upon sign out.
              </p>
            </>
          )}
        </div>
      </InkModal>
    </div>
  );
}
