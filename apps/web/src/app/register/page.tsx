"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Smartphone,
  UserPlus,
  XCircle,
} from "lucide-react";
import { InkButton, KryptLogo, OtpDigits } from "../../components/InkPrimitives";
import { COUNTRY_CODES } from "../../constants/mockData";
import { apiService } from "../../services/api";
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

  const setAuthCountry = useAppStore((s) => s.setAuthCountry);
  const setAuthPhone = useAppStore((s) => s.setAuthPhone);
  const setAuthOtp = useAppStore((s) => s.setAuthOtp);
  const clearAuthFeedback = useAppStore((s) => s.clearAuthFeedback);
  const requestOtp = useAppStore((s) => s.requestOtp);
  const verifyRegisterStep1 = useAppStore((s) => s.verifyRegisterStep1);
  const completeRegistration = useAppStore((s) => s.completeRegistration);

  const [step, setStep] = useState<"phone" | "otp" | "profile">("phone");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available?: boolean;
    reason?: string;
  }>({ checking: false });

  useEffect(() => {
    clearAuthFeedback();
  }, [clearAuthFeedback]);

  useEffect(() => {
    if (isAuthenticated) {
      router.replace(pendingConnectUsername ? "/discover" : "/chats");
    }
  }, [isAuthenticated, pendingConnectUsername, router]);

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
            href="/login"
            className="text-xs font-bold text-[var(--ink-primary)] underline"
          >
            Sign in instead
          </Link>
        </div>

        <div>
          <h1 className="font-display text-2xl font-extrabold">
            {step === "phone"
              ? "Create your account"
              : step === "otp"
              ? "Verify phone number"
              : "Claim your handle"}
          </h1>
          <p className="text-xs opacity-75 mt-1">
            {step === "phone"
              ? "Step 1 of 2 — verify your phone to generate device encryption keys."
              : step === "otp"
              ? `Sent OTP to ${authDraft.country.code} ${authDraft.phoneNumber}`
              : "Step 2 of 2 — choose your display name and unique @username."}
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
              Continue
            </InkButton>
          </form>
        ) : step === "otp" ? (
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
              Verify Code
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
        ) : (
          <form onSubmit={handleFinish} className="flex flex-col gap-4">
            <div>
              <label className="block text-xs font-bold mb-1">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Alex Rivera"
                autoFocus
                className="w-full rounded-xl ink-border px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary)]"
                style={{ background: "var(--ink-surface-low)" }}
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">@username</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="alex_r"
                className="w-full rounded-xl ink-border px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary)]"
                style={{ background: "var(--ink-surface-low)" }}
              />
              {username.trim().length >= 3 ? (
                <div className="mt-1 flex items-center gap-1 text-xs font-bold">
                  {usernameStatus.checking ? (
                    <span className="opacity-70">Checking availability...</span>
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
      </div>
    </div>
  );
}
