"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, KeyRound, Smartphone } from "lucide-react";
import { InkButton, KryptLogo, OtpDigits } from "../../components/InkPrimitives";
import { COUNTRY_CODES } from "../../constants/mockData";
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

  const setAuthCountry = useAppStore((s) => s.setAuthCountry);
  const setAuthPhone = useAppStore((s) => s.setAuthPhone);
  const setAuthOtp = useAppStore((s) => s.setAuthOtp);
  const clearAuthFeedback = useAppStore((s) => s.clearAuthFeedback);
  const requestOtp = useAppStore((s) => s.requestOtp);
  const loginWithOtp = useAppStore((s) => s.loginWithOtp);

  const [step, setStep] = useState<"phone" | "otp">("phone");

  useEffect(() => {
    clearAuthFeedback();
  }, [clearAuthFeedback]);

  useEffect(() => {
    if (isAuthenticated) {
      router.replace(pendingConnectUsername ? "/discover" : "/chats");
    }
  }, [isAuthenticated, pendingConnectUsername, router]);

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
      router.replace(pendingConnectUsername ? "/discover" : "/chats");
    }
  };

  return (
    <div className="min-h-dvh flex items-center justify-center p-4">
      <div
        className="w-full max-w-md rounded-3xl ink-border ink-shadow-md p-6 sm:p-8 flex flex-col gap-6"
        style={{ background: "var(--ink-surface-lowest)" }}
      >
        <div className="flex items-center justify-between">
          <Link href="/">
            <KryptLogo size="md" />
          </Link>
          <Link
            href="/register"
            className="text-xs font-bold text-[var(--ink-primary)] underline"
          >
            New to KRYPT?
          </Link>
        </div>

        <div>
          <h1 className="font-display text-2xl font-extrabold">
            {step === "phone" ? "Welcome back" : "Enter 6-digit code"}
          </h1>
          <p className="text-xs opacity-75 mt-1">
            {step === "phone"
              ? "Sign in with your phone number to sync your encrypted chats."
              : `Sent OTP to ${authDraft.country.code} ${authDraft.phoneNumber}`}
          </p>
        </div>

        {step === "phone" ? (
          <form onSubmit={handleRequestOtp} className="flex flex-col gap-4">
            <div>
              <label className="block text-xs font-bold mb-1.5">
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
                  className="rounded-xl ink-border px-2.5 py-2.5 text-sm font-bold bg-[var(--ink-surface-low)]"
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={`${c.code}-${c.country}`} value={`${c.code}|${c.country}`}>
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
                  className="flex-1 rounded-xl ink-border px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary)]"
                  style={{ background: "var(--ink-surface-low)" }}
                />
              </div>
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
              disabled={!authDraft.phoneNumber.trim()}
              className="w-full"
            >
              <Smartphone className="h-4 w-4" />
              Request Login Code
            </InkButton>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
            {demoOtpHint ? (
              <div
                className="rounded-xl ink-border px-3 py-2 text-xs font-bold text-center"
                style={{
                  background: "var(--ink-primary-fixed)",
                  color: "var(--ink-on-primary-fixed)",
                }}
              >
                {demoOtpHint}
              </div>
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
              Verify & Sign In
            </InkButton>

            <button
              type="button"
              onClick={() => {
                clearAuthFeedback();
                setStep("phone");
              }}
              className="inline-flex items-center justify-center gap-1 text-xs font-bold opacity-75 hover:opacity-100 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Change phone number
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
