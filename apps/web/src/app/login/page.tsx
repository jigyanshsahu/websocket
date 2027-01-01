"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, KeyRound, Mail, Smartphone } from "lucide-react";
import {
  InkBadge,
  InkButton,
  InkModal,
  KryptLogo,
  OtpDigits,
} from "../../components/InkPrimitives";
import { COUNTRY_CODES } from "../../constants/mockData";
import {
  resolvePostAuthDestination,
  sanitizeInternalRedirect,
} from "../../services/authRedirect";
import { useAppStore } from "../../store/useAppStore";

export default function LoginPage() {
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
  const loginWithOtp = useAppStore((s) => s.loginWithOtp);

  const [step, setStep] = useState<"contact" | "otp">("contact");
  const [legalDoc, setLegalDoc] = useState<"terms" | "privacy" | null>(null);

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

  const isEmail = authDraft.authMethod === "email";
  const targetDisplay = isEmail
    ? authDraft.email.trim()
    : `${authDraft.country.code} ${authDraft.phoneNumber}`;

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await requestOtp("login");
    if (ok) {
      setStep("otp");
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await loginWithOtp();
    if (ok) {
      const dest = resolvePostAuthDestination({
        pendingConnectUsername,
        postAuthRedirect,
      });
      if (postAuthRedirect) setPostAuthRedirect(null);
      router.replace(dest);
    }
  };

  const formCard = (
    <div className="w-full rounded-3xl ink-border ink-shadow-md ink-glass p-6 sm:p-8 flex flex-col gap-6">
      <div className="flex items-center justify-between gap-2">
        <InkBadge tone="secondary" inked className="-rotate-2">
          {step === "contact" ? "WELCOME BACK" : "VERIFY CODE"}
        </InkBadge>
        <Link
          href="/register"
          className="text-xs font-extrabold text-[var(--ink-primary)] underline"
        >
          New to KRYPT?
        </Link>
      </div>

      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight">
          {step === "contact" ? "Sign in to KRYPT" : "Enter 6-digit OTP"}
        </h1>
        <p className="text-xs font-medium opacity-75 mt-1">
          {step === "contact"
            ? "Use your email or phone number to receive a one-time login code."
            : `Sent verification code to ${targetDisplay}`}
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
              className="flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-all"
              style={
                isEmail
                  ? { background: "var(--grad-primary)", color: "#ffffff" }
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
              className="flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-all"
              style={
                !isEmail
                  ? { background: "var(--grad-primary)", color: "#ffffff" }
                  : undefined
              }
            >
              <Smartphone className="h-3.5 w-3.5" />
              Phone OTP
            </button>
          </div>

          {isEmail ? (
            <div>
              <label className="block text-[11px] font-extrabold tracking-wider uppercase text-[var(--ink-primary)] mb-1.5">
                Email Address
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
              <label className="block text-[11px] font-extrabold tracking-wider uppercase text-[var(--ink-primary)] mb-1.5">
                Phone Number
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
            Send Login Code
            <ArrowRight className="h-4 w-4" />
          </InkButton>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
          {demoOtpHint ? (
            <button
              type="button"
              onClick={() => setAuthOtp(demoOtpHint.replace(/\D/g, "").slice(0, 6).split(""))}
              className="rounded-xl ink-border px-3 py-2 text-xs font-extrabold text-center cursor-pointer"
              style={{
                background: "var(--ink-primary-fixed)",
                color: "var(--ink-on-primary-fixed)",
              }}
            >
              Demo OTP: {demoOtpHint} (Click to fill)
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
            <KeyRound className="h-4 w-4" />
            Verify &amp; Continue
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
      )}

      <p className="text-[11px] text-center opacity-70">
        By continuing, you agree to our{" "}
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
  );

  return (
    <div className="min-h-dvh flex flex-col justify-between px-4 sm:px-8 py-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between gap-4">
        <Link href="/">
          <KryptLogo size="md" />
        </Link>
        <InkBadge tone="secondary" inked>
          ● LOG IN
        </InkBadge>
      </div>

      <main className="my-8 grid grid-cols-1 min-[900px]:grid-cols-12 gap-8 items-center">
        {/* Desktop Stitch Showcase Hero */}
        <div className="hidden min-[900px]:flex min-[900px]:col-span-6 flex-col gap-5 pr-4">
          <div>
            <InkBadge tone="primary" inked className="-rotate-1">
              Instant Comic Messaging
            </InkBadge>
          </div>
          <h2 className="font-display text-5xl font-black tracking-tight leading-[1.06]">
            Jump back
            <br />
            into the{" "}
            <span
              className="bg-clip-text text-transparent"
              style={{ backgroundImage: "var(--grad-brand)" }}
            >
              chat.
            </span>
          </h2>
          <p className="text-sm opacity-80 leading-relaxed max-w-md">
            Verify with your one-time code to unlock your end-to-end encrypted
            threads, Sender-Key groups, and offline cache.
          </p>

          <div
            className="rounded-3xl ink-border ink-shadow-md p-5 flex flex-col gap-4 max-w-md"
            style={{ background: "var(--ink-surface-lowest)" }}
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <InkBadge tone="primary" inked className="-rotate-2">
                HEY BESTIE! 👋
              </InkBadge>
              <InkBadge tone="secondary" inked className="rotate-2">
                OTP IS ON THE WAY!
              </InkBadge>
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-[var(--ink-outline-variant)]">
              <span className="font-display font-extrabold text-sm">
                ♥ 14k+ active rooms
              </span>
              <InkBadge tone="primary">Live now</InkBadge>
            </div>
          </div>
        </div>

        {/* Auth Form Card */}
        <div className="min-[900px]:col-span-6 max-w-md w-full mx-auto">
          {formCard}
        </div>
      </main>

      <div className="text-center text-[11px] font-semibold opacity-60">
        KRYPT Zero-Knowledge Chat • End-to-End Encrypted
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
