"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ChevronRight,
  Lock,
  Phone,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
} from "lucide-react";
import { CookieBanner } from "../components/CookieBanner";
import {
  InkAvatar,
  InkBadge,
  InkButton,
  KryptLogo,
} from "../components/InkPrimitives";
import { resolvePostAuthDestination } from "../services/authRedirect";
import { useAppStore } from "../store/useAppStore";

const ONBOARDING_SLIDES = [
  {
    badge: "INKPOP E2EE MESSAGING",
    title: "Messaging, but make it fun.",
    highlight: "fun.",
    desc: "Expressive encrypted threads with stickers, voice waveforms, and zero-knowledge privacy.",
    bubbleTop: "WAIT WHAT 😂",
    bubbleBottom: "Meet at 7pm? 🔐",
  },
  {
    badge: "INSTANT CREW REACTIONS",
    title: "Built for real friend crews.",
    highlight: "crews.",
    desc: "Spin up Sender-Key encrypted groups, react instantly, and scan QR codes to add friends offline or online.",
    bubbleTop: "SO EXCITED!! 🎉",
    bubbleBottom: "Drop the weekend spot ✨",
  },
  {
    badge: "OFFLINE + WEB PUSH READY",
    title: "Never miss a beat anywhere.",
    highlight: "anywhere.",
    desc: "Read cached threads in IndexedDB offline, queue messages automatically, and jump into HD WebRTC calls.",
    bubbleTop: "OMG YES!! 🔥",
    bubbleBottom: "Audio & Video HD ready 🎥",
  },
];

const FEATURE_CARDS = [
  {
    icon: ShieldCheck,
    title: "True Double Ratchet",
    desc: "X3DH + XChaCha20-Poly1305 per-message keys plus 60-digit Safety Numbers.",
    cardBg: "var(--ink-secondary-fixed)",
    iconBg: "var(--ink-secondary-container)",
  },
  {
    icon: Users,
    title: "Friends & Live Calls",
    desc: "Scan friend QR cards, create Sender-Key groups, and hop into WebRTC P2P calls.",
    cardBg: "var(--ink-primary-fixed)",
    iconBg: "var(--ink-primary-container)",
  },
  {
    icon: Lock,
    title: "Offline First Vault",
    desc: "IndexedDB history search, automatic pending outbox sync, and PIN key backup.",
    cardBg: "var(--ink-tertiary-fixed)",
    iconBg: "var(--ink-tertiary)",
  },
];

export default function LandingPage() {
  const router = useRouter();
  const authHydrated = useAppStore((s) => s.authHydrated);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const pendingConnectUsername = useAppStore(
    (s) => s.pendingConnectUsername
  );
  const postAuthRedirect = useAppStore((s) => s.postAuthRedirect);
  const onboardingSlide = useAppStore((s) => s.onboardingSlide);
  const setOnboardingSlide = useAppStore((s) => s.setOnboardingSlide);

  useEffect(() => {
    if (authHydrated && isAuthenticated) {
      router.replace(
        resolvePostAuthDestination({ pendingConnectUsername, postAuthRedirect })
      );
    }
  }, [authHydrated, isAuthenticated, pendingConnectUsername, postAuthRedirect, router]);

  const activeSlide =
    ONBOARDING_SLIDES[onboardingSlide] ?? ONBOARDING_SLIDES[0];

  const handleMobileNext = () => {
    if (onboardingSlide < ONBOARDING_SLIDES.length - 1) {
      setOnboardingSlide(onboardingSlide + 1);
    } else {
      router.push("/register");
    }
  };

  return (
    <div className="min-h-dvh flex flex-col justify-between px-4 sm:px-8 py-6 max-w-6xl mx-auto">
      {/* Top Stitch Header */}
      <header className="flex items-center justify-between gap-4">
        <KryptLogo size="md" />
        <div className="flex items-center gap-2.5">
          <Link href="/login">
            <InkButton variant="outline" size="sm">
              Log In
            </InkButton>
          </Link>
          <Link href="/register">
            <InkButton variant="primary" size="sm">
              Sign Up
            </InkButton>
          </Link>
        </div>
      </header>

      {/* Mobile Interactive 3-Slide Stitch Onboarding (< 900px) */}
      <section className="min-[900px]:hidden my-8 flex flex-col items-center text-center gap-6">
        <div className="flex items-center gap-2">
          <InkBadge tone="secondary" inked className="-rotate-2">
            {activeSlide.badge}
          </InkBadge>
          <span className="text-[11px] font-extrabold opacity-65">
            {onboardingSlide + 1}/{ONBOARDING_SLIDES.length}
          </span>
        </div>

        {/* Comic Conversation Stage Card */}
        <div className="w-full max-w-sm rounded-3xl ink-border ink-shadow-lg p-5 ink-glass flex flex-col gap-3 text-left relative">
          <div className="flex items-center justify-between border-b border-[var(--ink-outline-variant)] pb-3">
            <div className="flex items-center gap-2.5">
              <InkAvatar name="Maya Chen" online={true} size="sm" />
              <div>
                <div className="font-display font-extrabold text-xs">
                  Weekend Crew
                </div>
                <div className="text-[10px] font-bold text-[var(--ink-secondary)]">
                  ● E2EE Active
                </div>
              </div>
            </div>
            <Sparkles className="h-4 w-4 text-[var(--ink-primary)]" />
          </div>

          <div className="self-end -rotate-1 rounded-2xl ink-border ink-shadow-sm px-3.5 py-2 text-xs font-extrabold text-white" style={{ background: "var(--grad-secondary)" }}>
            {activeSlide.bubbleTop}
          </div>

          <div className="self-start rounded-2xl ink-border px-3.5 py-2 text-xs font-bold" style={{ background: "var(--grad-incoming-bubble)" }}>
            {activeSlide.bubbleBottom}
          </div>
        </div>

        <div className="max-w-sm">
          <h1 className="font-display text-3xl font-black tracking-tight leading-tight">
            {activeSlide.title}
          </h1>
          <p className="text-sm opacity-80 mt-2 leading-relaxed">
            {activeSlide.desc}
          </p>
        </div>

        {/* Carousel Dots */}
        <div className="flex items-center gap-2">
          {ONBOARDING_SLIDES.map((s, idx) => (
            <button
              key={s.badge}
              type="button"
              aria-label={`Slide ${idx + 1}`}
              onClick={() => setOnboardingSlide(idx)}
              className={`h-2.5 rounded-full ink-border transition-all cursor-pointer ${
                idx === onboardingSlide ? "w-7" : "w-2.5 opacity-45"
              }`}
              style={{
                background:
                  idx === onboardingSlide
                    ? "var(--grad-primary)"
                    : "var(--ink-surface-high)",
              }}
            />
          ))}
        </div>

        <div className="w-full max-w-sm flex flex-col gap-3">
          <InkButton
            variant="primary"
            size="lg"
            className="w-full"
            onClick={handleMobileNext}
          >
            {onboardingSlide < ONBOARDING_SLIDES.length - 1 ? (
              <>
                Next
                <ChevronRight className="h-4 w-4" />
              </>
            ) : (
              <>
                Get Started
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </InkButton>
          <Link
            href="/login"
            className="text-xs font-bold text-[var(--ink-primary)] underline"
          >
            Already have an account? Log In
          </Link>
        </div>
      </section>

      {/* Desktop 2-Column Stitch Editorial Hero (>= 900px) */}
      <main className="hidden min-[900px]:flex flex-col gap-10 my-8">
        <div className="grid grid-cols-12 gap-10 items-center">
          {/* Hero Left Column */}
          <div className="col-span-6 flex flex-col gap-5">
            <div>
              <InkBadge tone="secondary" inked className="-rotate-1">
                ✨ Now with Sender Keys & Web Push
              </InkBadge>
            </div>
            <h1 className="font-display text-5xl xl:text-6xl font-black tracking-tight leading-[1.06]">
              Messaging,
              <br />
              but make it{" "}
              <span
                className="bg-clip-text text-transparent"
                style={{ backgroundImage: "var(--grad-brand)" }}
              >
                fun.
              </span>
            </h1>
            <p className="text-base opacity-80 leading-relaxed max-w-lg">
              Ditch sterile chat rooms. KRYPT brings your crew together with
              expressive reactions, instant voice waveforms, offline sync, and
              true zero-knowledge E2EE encryption across desktop &amp; mobile browsers.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link href="/register">
                <InkButton variant="primary" size="lg">
                  Get Started
                  <ArrowRight className="h-4 w-4" />
                </InkButton>
              </Link>
              <Link href="/login">
                <InkButton variant="outline" size="lg">
                  Log In
                </InkButton>
              </Link>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <div className="flex -space-x-2">
                <InkAvatar name="Maya Chen" size="sm" />
                <InkAvatar name="Leo Park" size="sm" isGroup />
                <InkAvatar name="Sora Sato" size="sm" />
              </div>
              <p className="text-xs font-semibold opacity-75">
                <strong className="opacity-100">12,000+</strong> friend crews
                messaging securely
              </p>
            </div>
          </div>

          {/* Hero Right Column: Interactive Comic Preview Window */}
          <div className="col-span-6">
            <div className="rounded-[28px] ink-border ink-shadow-lg p-5 ink-glass flex flex-col gap-3.5">
              {/* Mini Chat Header */}
              <div
                className="rounded-2xl ink-border ink-shadow-sm px-4 py-3 flex items-center justify-between"
                style={{ background: "var(--ink-surface-lowest)" }}
              >
                <div className="flex items-center gap-3">
                  <div
                    className="h-10 w-10 rounded-2xl ink-border flex items-center justify-center"
                    style={{ background: "var(--ink-primary-fixed)" }}
                  >
                    <Sparkles
                      className="h-5 w-5"
                      style={{ color: "var(--ink-primary)" }}
                    />
                  </div>
                  <div>
                    <div className="font-display font-extrabold text-sm">
                      Weekend Crew
                    </div>
                    <div className="text-[11px] font-bold text-[var(--ink-secondary)]">
                      ● 4 online now • E2EE
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 opacity-70">
                  <Phone className="h-4 w-4" />
                  <Video className="h-4 w-4" />
                </div>
              </div>

              {/* Comic Chat Bubbles */}
              <div className="flex flex-col gap-2.5 py-2">
                <div className="self-start max-w-[80%] rounded-2xl rounded-tl-xs ink-border px-4 py-2.5 text-sm font-semibold" style={{ background: "var(--grad-incoming-bubble)" }}>
                  <div className="text-[11px] font-extrabold text-[var(--ink-primary)] mb-0.5">
                    Maya
                  </div>
                  Scan my QR card and jump into the rooftop hangout at 7! 🚀
                  <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold ink-border" style={{ background: "var(--ink-primary-fixed)" }}>
                    🔥 4
                  </div>
                </div>

                <div className="self-end max-w-[75%] rounded-2xl rounded-tr-xs ink-border ink-shadow-sm px-4 py-2.5 text-sm font-extrabold text-white" style={{ background: "var(--grad-primary)" }}>
                  Already queuing the playlist &amp; sharing photos P2P! 🎧🔐
                </div>

                <div className="self-start flex items-center gap-2">
                  <span
                    className="rounded-xl ink-border px-3 py-1 text-xs font-extrabold rotate-1"
                    style={{
                      background: "var(--ink-secondary-fixed)",
                      color: "var(--ink-on-secondary-fixed)",
                    }}
                  >
                    HEY BESTIE! 👋
                  </span>
                  <span className="text-[11px] font-bold opacity-65">
                    Leo is typing...
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom 3 Pastel Stitch Feature Cards */}
        <div className="grid grid-cols-3 gap-5">
          {FEATURE_CARDS.map((f) => {
            const Icon = f.icon;
            return (
              <div
                key={f.title}
                className="rounded-3xl ink-border ink-shadow-md p-5 flex flex-col gap-3"
                style={{ background: f.cardBg }}
              >
                <div
                  className="h-11 w-11 rounded-2xl ink-border flex items-center justify-center text-white"
                  style={{ background: f.iconBg }}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="font-display font-black text-base text-[var(--ink-on-surface)]">
                  {f.title}
                </h2>
                <p className="text-xs font-medium leading-relaxed text-[var(--ink-on-surface)] opacity-80">
                  {f.desc}
                </p>
              </div>
            );
          })}
        </div>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold opacity-70 pt-4 border-t border-[var(--ink-outline-variant)]">
        <span className="font-display font-black tracking-wide text-[var(--ink-primary)] opacity-100">
          KRYPT
        </span>
        <span>Zero-Knowledge E2EE • Offline IndexedDB • Web &amp; Mobile</span>
      </footer>

      <CookieBanner />
    </div>
  );
}
