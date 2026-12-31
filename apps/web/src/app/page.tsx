"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Lock,
  Mic,
  QrCode,
  ShieldCheck,
  Users,
  Video,
} from "lucide-react";
import { CookieBanner } from "../components/CookieBanner";
import {
  InkBadge,
  InkButton,
  KryptLogo,
} from "../components/InkPrimitives";
import { useAppStore } from "../store/useAppStore";

const HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    title: "X3DH + Double Ratchet",
    desc: "Forward secrecy per message plus 60-digit out-of-band Safety Numbers.",
  },
  {
    icon: Users,
    title: "Sender Keys Groups",
    desc: "HMAC-SHA256 + Ed25519 authenticated group messaging with epoch rotation.",
  },
  {
    icon: Mic,
    title: "Encrypted Voice & Media",
    desc: "Waveform voice notes and XChaCha20-Poly1305 encrypted attachments.",
  },
  {
    icon: QrCode,
    title: "QR Friends & Offline First",
    desc: "Scan ISO 18004 friend cards, search IndexedDB history offline, sync seamlessly.",
  },
  {
    icon: Video,
    title: "WebRTC Calls & P2P Files",
    desc: "Encrypted DTLS-SRTP audio/video calls and direct peer-to-peer file streaming.",
  },
  {
    icon: Lock,
    title: "Multi-Device PIN Vault",
    desc: "Zero-knowledge PBKDF2-SHA256 key backup synced safely across browsers and apps.",
  },
];

export default function LandingPage() {
  const router = useRouter();
  const authHydrated = useAppStore((s) => s.authHydrated);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const pendingConnectUsername = useAppStore(
    (s) => s.pendingConnectUsername
  );

  useEffect(() => {
    if (authHydrated && isAuthenticated && !pendingConnectUsername) {
      router.replace("/chats");
    }
  }, [authHydrated, isAuthenticated, pendingConnectUsername, router]);

  return (
    <div className="min-h-dvh flex flex-col justify-between px-4 sm:px-8 py-6 max-w-6xl mx-auto">
      <header className="flex items-center justify-between gap-4">
        <KryptLogo size="md" />
        <div className="flex items-center gap-2.5">
          <Link href="/login">
            <InkButton variant="outline" size="sm">
              Sign In
            </InkButton>
          </Link>
          <Link href="/register">
            <InkButton variant="primary" size="sm">
              Create Account
            </InkButton>
          </Link>
        </div>
      </header>

      <main className="my-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-6 flex flex-col gap-5">
          <div>
            <InkBadge tone="secondary">WEB + MOBILE BROWSER</InkBadge>
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.08]">
            Private messaging with{" "}
            <span
              className="bg-clip-text text-transparent"
              style={{ backgroundImage: "var(--grad-primary)" }}
            >
              cryptographic pop.
            </span>
          </h1>
          <p className="text-base opacity-80 leading-relaxed max-w-xl">
            KRYPT brings Signal-grade end-to-end encryption, encrypted voice
            notes, QR friend passes, WebRTC calls, and offline IndexedDB search
            directly into your desktop or mobile browser.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link href="/register">
              <InkButton variant="primary" size="lg">
                Start Encrypted Chat
                <ArrowRight className="h-5 w-5" />
              </InkButton>
            </Link>
            <Link href="/login">
              <InkButton variant="outline" size="lg">
                I already have an account
              </InkButton>
            </Link>
          </div>
        </div>

        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-2xl ink-border ink-shadow-sm p-4 flex flex-col gap-2"
                style={{ background: "var(--ink-surface-lowest)" }}
              >
                <div
                  className="h-9 w-9 rounded-xl ink-border flex items-center justify-center text-white"
                  style={{ background: "var(--grad-primary)" }}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <h2 className="font-display font-extrabold text-sm">
                  {item.title}
                </h2>
                <p className="text-xs opacity-75 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            );
          })}
        </div>
      </main>

      <footer className="text-xs opacity-65 flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-[var(--ink-outline-variant)]">
        <span>KRYPT • X3DH, Double Ratchet, Sender Keys & XChaCha20-Poly1305</span>
        <span>Zero plaintext stored on servers</span>
      </footer>

      <CookieBanner />
    </div>
  );
}
