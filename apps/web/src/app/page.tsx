"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ChevronRight,
  Phone,
  ShieldCheck,
  Smile,
  Sparkles,
  Users,
  Video,
} from "lucide-react";
import { CookieBanner } from "../components/CookieBanner";
import {
  InkAvatar,
  InkBadge,
  KryptLogo,
} from "../components/InkPrimitives";
import { resolvePostAuthDestination } from "../services/authRedirect";
import { useAppStore } from "../store/useAppStore";

const ONBOARDING_SLIDES = [
  {
    badge: "Now with live crew reactions",
    title: "Messaging, but make it fun.",
    desc: "Expressive encrypted threads with stickers, emoji reactions, and lively group chats.",
    bubbleTop: "Who's down for rooftop tacos? 🌮",
    bubbleBottom: "Say less!! Bringing my camera ✨",
  },
  {
    badge: "Built for real friend crews",
    title: "Spin up Sender-Key groups.",
    desc: "Share moments, react instantly, and scan QR codes to add friends offline or online.",
    bubbleTop: "SO EXCITED!! 🎉",
    bubbleBottom: "Drop the weekend spot ✨",
  },
  {
    badge: "End-to-end privacy built in",
    title: "Private, offline & live ready.",
    desc: "Cached threads in IndexedDB, automatic outbox sync, and HD WebRTC calls.",
    bubbleTop: "OMG YES!! 🔥",
    bubbleBottom: "Audio & Video HD ready 🎥",
  },
];

const FEATURE_CARDS = [
  {
    icon: Smile,
    title: "Stickers & Reactions",
    desc: "React to any message in a tap with custom sticker packs, animated emoji bursts, and playful quick replies.",
    cardBg: "var(--ink-secondary-fixed)",
    iconBg: "var(--ink-secondary-container)",
    titleColor: "var(--ink-on-secondary-fixed)",
    descColor: "var(--ink-on-secondary-fixed-variant)",
  },
  {
    icon: Users,
    title: "Group Chats & Crew",
    desc: "Spin up dedicated spaces for weekend plans, inside jokes, and photo dumps with live online presence.",
    cardBg: "var(--ink-primary-fixed)",
    iconBg: "var(--ink-primary-container)",
    titleColor: "var(--ink-on-primary-fixed)",
    descColor: "var(--ink-on-primary-fixed-variant)",
  },
  {
    icon: ShieldCheck,
    title: "End-to-End Privacy",
    desc: "Your late-night rants and crew photos stay strictly between you and your friends with built-in encryption.",
    cardBg: "var(--ink-tertiary-fixed)",
    iconBg: "var(--ink-tertiary-container)",
    titleColor: "var(--ink-on-tertiary-fixed)",
    descColor: "var(--ink-on-tertiary-fixed-variant)",
  },
];

export default function LandingPage() {
  const router = useRouter();
  const authHydrated = useAppStore((s) => s.authHydrated);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const pendingConnectUsername = useAppStore((s) => s.pendingConnectUsername);
  const postAuthRedirect = useAppStore((s) => s.postAuthRedirect);
  const onboardingSlide = useAppStore((s) => s.onboardingSlide);
  const setOnboardingSlide = useAppStore((s) => s.setOnboardingSlide);
  const appearance = useAppStore((s) => s.settings.appearance);
  const setAppearance = useAppStore((s) => s.setAppearance);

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
    <div className="min-h-dvh stitch-landing-bg flex flex-col justify-between">
      {/* Stitch Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-[var(--ink-surface)]/90 backdrop-blur-md">
        <nav
          aria-label="Primary Navigation"
          className="flex justify-between items-center w-full max-w-7xl mx-auto px-6 py-4"
        >
          <Link href="/" className="flex items-center gap-2.5">
            <KryptLogo size="sm" inked={false} />
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="px-5 py-2.5 rounded-full font-display font-bold text-sm text-[var(--ink-on-surface-variant)] bg-[var(--ink-surface-lowest)] hover:bg-[var(--ink-surface-container)] stitch-comic-sm active:translate-x-0.5 active:translate-y-0.5 transition-[transform,background-color]"
            >
              Log In
            </Link>
            <Link
              href="/register"
              className="px-6 py-2.5 rounded-full font-display font-bold text-sm text-white bg-[var(--ink-primary-container)] hover:bg-[var(--ink-primary)] stitch-comic-sm active:translate-x-0.5 active:translate-y-0.5 transition-[transform,background-color]"
            >
              Sign Up
            </Link>
          </div>
        </nav>
      </header>

      {/* Mobile Interactive 3-Slide Stitch Onboarding (< 900px) */}
      <section className="min-[900px]:hidden px-5 my-8 flex flex-col items-center text-center gap-6">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[var(--ink-secondary-fixed)] text-[var(--ink-on-secondary-fixed)] font-display font-bold text-xs">
            <span className="w-2 h-2 rounded-full bg-[var(--ink-secondary-container)]" />
            <span>{activeSlide.badge}</span>
          </div>
          <span className="text-[11px] font-bold opacity-65">
            {onboardingSlide + 1}/{ONBOARDING_SLIDES.length}
          </span>
        </div>

        <div className="w-full max-w-sm rounded-2xl bg-[var(--ink-surface-lowest)] stitch-comic-lg p-5 flex flex-col gap-3 text-left">
          <div className="flex items-center justify-between bg-[var(--ink-surface-low)] rounded-xl px-3.5 py-2.5 stitch-comic-sm">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-[var(--ink-primary-fixed)] flex items-center justify-center">
                <Sparkles className="h-4 w-4 text-[var(--ink-primary)]" />
              </div>
              <div>
                <div className="font-display font-bold text-xs">
                  Weekend Crew
                </div>
                <div className="text-[10px] font-semibold text-[var(--ink-secondary)]">
                  ● 4 online now
                </div>
              </div>
            </div>
            <Phone className="h-4 w-4 opacity-70" />
          </div>

          <div className="self-start max-w-[85%] rounded-2xl rounded-bl-sm bg-[var(--ink-surface-low)] stitch-comic-sm px-3.5 py-2.5 text-xs font-medium">
            {activeSlide.bubbleTop}
          </div>

          <div className="self-end max-w-[85%] rounded-2xl rounded-br-sm bg-[var(--ink-primary-container)] text-white stitch-comic-sm px-3.5 py-2.5 text-xs font-semibold">
            {activeSlide.bubbleBottom}
          </div>
        </div>

        <div className="max-w-sm">
          <h1 className="font-display text-3xl font-extrabold tracking-tight leading-tight">
            {activeSlide.title}
          </h1>
          <p className="text-sm text-[var(--ink-on-surface-variant)] mt-2 leading-relaxed">
            {activeSlide.desc}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {ONBOARDING_SLIDES.map((s, idx) => (
            <button
              key={s.badge}
              type="button"
              aria-label={`Slide ${idx + 1}`}
              onClick={() => setOnboardingSlide(idx)}
              className={`h-2.5 rounded-full transition-colors cursor-pointer ${
                idx === onboardingSlide
                  ? "w-7 bg-[var(--ink-primary-container)]"
                  : "w-2.5 bg-[var(--ink-outline-variant)]"
              }`}
            />
          ))}
        </div>

        <div className="w-full max-w-sm flex flex-col gap-3">
          <button
            type="button"
            onClick={handleMobileNext}
            className="w-full inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full bg-[var(--ink-primary-container)] hover:bg-[var(--ink-primary)] text-white font-display font-bold text-sm stitch-comic-sm cursor-pointer"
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
          </button>
          <Link
            href="/login"
            className="text-xs font-bold text-[var(--ink-primary)] underline"
          >
            Already have an account? Log In
          </Link>
        </div>
      </section>

      {/* Desktop 2-Column Stitch Editorial Hero (>= 900px) */}
      <main className="hidden min-[900px]:block w-full max-w-7xl mx-auto px-6 pt-8 pb-16">
        <section className="grid grid-cols-12 gap-12 items-center py-8 lg:py-12">
          {/* Left Column */}
          <div className="col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[var(--ink-secondary-fixed)] text-[var(--ink-on-secondary-fixed)] font-display font-bold text-xs">
              <span className="w-2 h-2 rounded-full bg-[var(--ink-secondary-container)] animate-pulse motion-reduce:animate-none" />
              <span>Now with live crew reactions</span>
            </div>

            <h1 className="font-display text-5xl xl:text-[56px] font-extrabold tracking-[-0.02em] leading-[1.08] text-[var(--ink-on-surface)]">
              Messaging, but make it{" "}
              <span className="text-[var(--ink-primary-container)]">fun.</span>
            </h1>

            <p className="text-base text-[var(--ink-on-surface-variant)] max-w-xl leading-relaxed">
              Ditch the sterile chat rooms. KRYPT brings your crew together with
              expressive stickers, instant emoji reactions, and lively group
              threads that feel like hanging out in person.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                href="/register"
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-[var(--ink-primary-container)] text-white font-display font-bold text-sm hover:bg-[var(--ink-primary)] stitch-comic-sm active:translate-x-0.5 active:translate-y-0.5 transition-[transform,background-color]"
              >
                <span>Get Started</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-[var(--ink-surface-low)] text-[var(--ink-on-surface)] font-display font-bold text-sm hover:bg-[var(--ink-surface-container)] stitch-comic-sm active:translate-x-0.5 active:translate-y-0.5 transition-[transform,background-color]"
              >
                <span>Log In</span>
              </Link>
            </div>

            <div className="flex items-center gap-4 pt-4">
              <div className="flex -space-x-2.5">
                <InkAvatar name="Maya Chen" size="sm" />
                <InkAvatar name="Leo Park" size="sm" isGroup />
                <InkAvatar name="Sora Sato" size="sm" />
              </div>
              <p className="text-xs text-[var(--ink-on-surface-variant)]">
                <span className="font-display font-bold text-[var(--ink-on-surface)]">
                  12,000+
                </span>{" "}
                friend crews already chatting
              </p>
            </div>
          </div>

          {/* Right Column: Interactive Stitch Chat Preview Card */}
          <div className="col-span-6">
            <div className="bg-[var(--ink-surface-lowest)] rounded-2xl p-6 space-y-5 stitch-comic-lg">
              {/* Light / Dark Switcher Pill */}
              <div className="flex justify-end">
                <div className="inline-flex items-center gap-1 bg-[var(--ink-surface-low)] rounded-full p-1 font-display font-bold text-[11px] stitch-comic-sm">
                  <button
                    type="button"
                    onClick={() => setAppearance("light")}
                    className={`px-2.5 py-0.5 rounded-full cursor-pointer transition-colors ${
                      appearance === "light"
                        ? "bg-[var(--ink-surface-lowest)] text-[var(--ink-on-surface)]"
                        : "text-[var(--ink-on-surface-variant)]"
                    }`}
                  >
                    Light
                  </button>
                  <button
                    type="button"
                    onClick={() => setAppearance("dark")}
                    className={`px-2.5 py-0.5 rounded-full cursor-pointer transition-colors ${
                      appearance === "dark"
                        ? "bg-[var(--ink-primary-container)] text-white"
                        : "text-[var(--ink-on-surface-variant)]"
                    }`}
                  >
                    Dark
                  </button>
                </div>
              </div>

              {/* Chat Preview Header */}
              <div className="flex items-center justify-between bg-[var(--ink-surface-low)] rounded-xl px-4 py-3 stitch-comic-sm">
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <div className="w-11 h-11 rounded-full bg-[var(--ink-primary-fixed)] flex items-center justify-center text-lg">
                      ✨
                    </div>
                    <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[var(--ink-secondary-container)] ring-2 ring-[var(--ink-surface-low)]" />
                  </div>
                  <div>
                    <h2 className="font-display font-bold text-[17px] leading-tight">
                      Weekend Crew
                    </h2>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="w-2 h-2 rounded-full bg-[var(--ink-secondary-container)]" />
                      <span className="text-xs text-[var(--ink-on-surface-variant)]">
                        4 online now
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-9 h-9 rounded-full bg-[var(--ink-surface-lowest)] text-[var(--ink-on-surface-variant)] flex items-center justify-center">
                    <Phone className="h-4 w-4" />
                  </span>
                  <span className="w-9 h-9 rounded-full bg-[var(--ink-surface-lowest)] text-[var(--ink-on-surface-variant)] flex items-center justify-center">
                    <Video className="h-4 w-4" />
                  </span>
                </div>
              </div>

              {/* Message Thread */}
              <div className="space-y-4">
                <div className="flex items-end gap-3">
                  <InkAvatar name="Maya" size="sm" online />
                  <div className="space-y-1 max-w-[78%]">
                    <span className="font-display font-bold text-[11px] text-[var(--ink-on-surface-variant)] ml-1">
                      Maya • 4:18 PM
                    </span>
                    <div className="bg-[var(--ink-surface-low)] text-[var(--ink-on-surface)] rounded-2xl rounded-bl-sm px-4 py-3 text-sm font-medium stitch-comic-sm">
                      Who&apos;s down for rooftop tacos + arcade night? 🌮🕹️
                    </div>
                    <div className="flex items-center gap-1.5 pt-0.5">
                      <InkBadge tone="secondary">🔥 3</InkBadge>
                      <InkBadge tone="primary">🙌 2</InkBadge>
                    </div>
                  </div>
                </div>

                <div className="flex items-end justify-end gap-3">
                  <div className="space-y-1 max-w-[78%] flex flex-col items-end">
                    <div className="bg-[var(--ink-primary-container)] text-white rounded-2xl rounded-br-sm px-4 py-3 text-sm font-medium stitch-comic-sm">
                      Say less!! Bringing my camera too 📸✨
                    </div>
                    <span className="font-display font-bold text-[11px] text-[var(--ink-on-surface-variant)] mr-1">
                      Seen by all
                    </span>
                  </div>
                </div>

                <div className="flex items-end gap-3">
                  <InkAvatar name="Leo" size="sm" online />
                  <div className="space-y-1.5 max-w-[78%]">
                    <span className="font-display font-bold text-[11px] text-[var(--ink-on-surface-variant)] ml-1">
                      Leo • 4:20 PM
                    </span>
                    <div className="inline-flex items-center gap-3 bg-[var(--ink-tertiary-fixed)] text-[var(--ink-on-tertiary-fixed)] rounded-2xl rounded-bl-sm px-4 py-3 stitch-comic-sm">
                      <span className="text-xl leading-none">🪩</span>
                      <span className="font-display font-bold text-sm">
                        OMW in 10 mins!
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Preview Composer */}
              <div className="pt-1">
                <div className="flex items-center gap-2 bg-[var(--ink-surface-low)] rounded-full px-4 py-2 stitch-comic-sm">
                  <Smile className="h-5 w-5 text-[var(--ink-secondary-container)] shrink-0" />
                  <span className="flex-1 text-sm text-[var(--ink-on-surface-variant)]">
                    Drop a message or sticker…
                  </span>
                  <Link
                    href="/register"
                    className="px-4 py-1.5 rounded-full bg-[var(--ink-primary-container)] text-white font-display font-bold text-xs hover:bg-[var(--ink-primary)] transition-colors"
                  >
                    Send
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3-Card Pastel Feature Highlight Row */}
        <section aria-label="Key Features" className="pt-8 pb-4">
          <div className="grid grid-cols-3 gap-6">
            {FEATURE_CARDS.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="rounded-2xl p-6 space-y-4 stitch-comic-lg hover:-translate-y-1 transition-transform"
                  style={{ background: f.cardBg }}
                >
                  <div
                    className="w-12 h-12 rounded-xl text-white flex items-center justify-center"
                    style={{ background: f.iconBg }}
                  >
                    <Icon className="h-6 w-6" />
                  </div>
                  <div className="space-y-2">
                    <h3
                      className="font-display text-lg font-bold"
                      style={{ color: f.titleColor }}
                    >
                      {f.title}
                    </h3>
                    <p
                      className="text-sm leading-relaxed"
                      style={{ color: f.descColor }}
                    >
                      {f.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Minimal Stitch Footer */}
      <footer className="w-full max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-[var(--ink-on-surface-variant)] text-xs">
        <span className="font-display text-lg font-bold text-[var(--ink-primary)]">
          KRYPT
        </span>
        <div className="flex items-center gap-6 font-medium">
          <Link href="/login" className="hover:text-[var(--ink-on-surface)] transition-colors">
            Privacy
          </Link>
          <Link href="/login" className="hover:text-[var(--ink-on-surface)] transition-colors">
            Terms
          </Link>
          <Link href="/register" className="hover:text-[var(--ink-on-surface)] transition-colors">
            Support
          </Link>
        </div>
      </footer>

      <CookieBanner />
    </div>
  );
}
