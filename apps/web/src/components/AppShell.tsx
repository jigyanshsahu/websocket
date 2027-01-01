"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Compass,
  KeyRound,
  MessageSquare,
  Moon,
  QrCode,
  Settings,
  ShieldAlert,
  Sun,
  User,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { CallOverlay } from "./CallOverlay";
import { CookieBanner } from "./CookieBanner";
import {
  InkAvatar,
  InkButton,
  InkModal,
  KryptLogo,
  NetworkBanner,
} from "./InkPrimitives";
import { QrFriendModal } from "./QrFriendModal";

export function AppShell({
  children,
  hideMobileNav = false,
}: {
  children: React.ReactNode;
  hideMobileNav?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const authHydrated = useAppStore((s) => s.authHydrated);
  const profile = useAppStore((s) => s.profile);
  const conversations = useAppStore((s) => s.conversations);
  const pendingIncoming = useAppStore((s) => s.pendingConnections.incoming);
  const settings = useAppStore((s) => s.settings);
  const setAppearance = useAppStore((s) => s.setAppearance);
  const isOnline = useAppStore((s) => s.isOnline);
  const wsConnected = useAppStore((s) => s.wsConnected);
  const isSyncingOutbox = useAppStore((s) => s.isSyncingOutbox);
  const outboxQueue = useAppStore((s) => s.outboxQueue);
  const flushOutboxQueue = useAppStore((s) => s.flushOutboxQueue);
  const setPostAuthRedirect = useAppStore((s) => s.setPostAuthRedirect);

  const needsKeyRestore = useAppStore((s) => s.needsKeyRestore);
  const keyBackupPromptDismissed = useAppStore(
    (s) => s.keyBackupPromptDismissed
  );
  const dismissKeyBackupPrompt = useAppStore((s) => s.dismissKeyBackupPrompt);
  const restoreKeyBackupPin = useAppStore((s) => s.restoreKeyBackupPin);

  const [qrOpen, setQrOpen] = useState(false);
  const [restorePin, setRestorePin] = useState("");
  const [restoreErr, setRestoreErr] = useState("");
  const [restoring, setRestoring] = useState(false);

  const totalUnread = useMemo(
    () =>
      conversations.reduce(
        (sum, c) =>
          sum + ((c.unreadCount || (c.unread ? 1 : 0)) > 0 ? c.unreadCount || 1 : 0),
        0
      ),
    [conversations]
  );

  React.useEffect(() => {
    if (authHydrated && !isAuthenticated) {
      if (typeof window !== "undefined") {
        const target = `${window.location.pathname}${window.location.search}`;
        if (target && target !== "/" && !target.startsWith("/login") && !target.startsWith("/register")) {
          setPostAuthRedirect(target);
        }
      }
      router.replace("/login");
    }
  }, [authHydrated, isAuthenticated, router, setPostAuthRedirect]);

  const primaryItems = [
    {
      href: "/chats",
      label: "Chats",
      icon: MessageSquare,
      badge: totalUnread,
      active: pathname === "/chats" || pathname?.startsWith("/chats/"),
    },
    {
      href: "/discover",
      label: "Discover",
      icon: Compass,
      badge: pendingIncoming.length,
      active: pathname === "/discover",
    },
    {
      href: "/profile",
      label: "Profile",
      icon: User,
      badge: 0,
      active: pathname === "/profile",
    },
  ];

  const mobileNavItems = [
    ...primaryItems,
    {
      href: "/settings",
      label: "Settings",
      icon: Settings,
      badge: 0,
      active: pathname === "/settings",
    },
  ];

  const settingsActive = pathname === "/settings";

  const handleRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    setRestoreErr("");
    setRestoring(true);
    const res = await restoreKeyBackupPin(restorePin.trim());
    setRestoring(false);
    if (!res.ok) {
      setRestoreErr(res.error || "Incorrect PIN");
    } else {
      setRestorePin("");
    }
  };

  if (!authHydrated || !isAuthenticated) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-6">
        <div
          className="rounded-3xl ink-border ink-shadow-md ink-glass px-8 py-7 flex flex-col items-center gap-4"
        >
          <KryptLogo size="lg" />
          <p className="text-sm font-bold opacity-80">
            Unlocking encrypted workspace...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-dvh w-full flex flex-col min-[900px]:flex-row overflow-hidden">
      {/* Stitch Desktop Expanded Left Sidebar (>= 900px) */}
      <aside className="hidden min-[900px]:flex flex-col justify-between w-64 shrink-0 px-4 py-5 border-r-2 border-[var(--ink-border)] ink-glass">
        <div className="flex flex-col gap-5">
          {/* Brand Header + Live Online Pill */}
          <div className="flex items-center justify-between gap-2 px-1">
            <Link href="/chats" title="KRYPT">
              <KryptLogo size="sm" showWordmark={true} />
            </Link>

            <div
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--ink-border)]/40 text-[11px] font-bold"
              style={{ background: "var(--ink-surface-lowest)" }}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isOnline ? "bg-[#ec4899]" : "bg-amber-500"
                }`}
              />
              <span className="opacity-85">
                {isOnline ? "Online" : "Offline"}
              </span>
            </div>
          </div>

          {/* Clickable User Mini Card */}
          <Link
            href="/profile"
            className="rounded-2xl ink-border ink-shadow-sm p-2.5 flex items-center gap-3 hover:-translate-y-0.5 transition-transform"
            style={{ background: "var(--ink-surface-lowest)" }}
          >
            <InkAvatar
              name={profile.name}
              avatar={profile.avatar}
              online={wsConnected}
              size="md"
            />
            <div className="min-w-0 flex-1">
              <div className="font-display font-extrabold text-sm truncate">
                {profile.name}
              </div>
              <div className="text-[11px] font-semibold opacity-70 truncate">
                @{profile.username}
              </div>
            </div>
          </Link>

          {/* Primary Labeled Nav Items */}
          <nav className="flex flex-col gap-1.5">
            {primaryItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm font-extrabold transition-all ${
                    item.active
                      ? "ink-border ink-shadow-sm text-[var(--ink-primary)]"
                      : "border-2 border-transparent opacity-80 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5"
                  }`}
                  style={
                    item.active
                      ? { background: "var(--grad-highlight)" }
                      : undefined
                  }
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-5 w-5 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge > 0 ? (
                    <span
                      className="min-w-5 h-5 px-1.5 rounded-full text-[11px] font-extrabold text-white border border-[var(--ink-border)] flex items-center justify-center"
                      style={{
                        background: item.active
                          ? "var(--grad-primary)"
                          : "var(--grad-secondary)",
                      }}
                    >
                      {item.badge > 99 ? "99+" : item.badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Actions: QR, Theme & Settings */}
        <div className="flex flex-col gap-2.5">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl ink-border ink-shadow-sm text-xs font-extrabold hover:-translate-y-0.5 transition-transform cursor-pointer"
              style={{
                background: "var(--ink-primary-fixed)",
                color: "var(--ink-on-primary-fixed)",
              }}
            >
              <QrCode className="h-4 w-4" />
              <span>QR Add</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setAppearance(settings.appearance === "dark" ? "light" : "dark")
              }
              title="Toggle Light / Dark theme"
              className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl ink-border ink-shadow-sm text-xs font-extrabold hover:-translate-y-0.5 transition-transform cursor-pointer"
              style={{ background: "var(--ink-surface-lowest)" }}
            >
              {settings.appearance === "dark" ? (
                <>
                  <Sun className="h-4 w-4" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4" />
                  <span>Dark</span>
                </>
              )}
            </button>
          </div>

          <Link
            href="/settings"
            className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-extrabold transition-all ${
              settingsActive
                ? "ink-border ink-shadow-sm text-[var(--ink-primary)]"
                : "border-2 border-transparent opacity-80 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5"
            }`}
            style={
              settingsActive
                ? { background: "var(--grad-highlight)" }
                : undefined
            }
          >
            <Settings className="h-5 w-5 shrink-0" />
            <span>Settings & Privacy</span>
          </Link>
        </div>
      </aside>

      {/* Main Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        <NetworkBanner
          isOnline={isOnline}
          wsConnected={wsConnected}
          isSyncingOutbox={isSyncingOutbox}
          pendingCount={outboxQueue.length}
          onSyncNow={() => void flushOutboxQueue()}
        />

        <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {children}
        </main>

        {/* Mobile Floating InkPop Tab Bar (< 900px) */}
        {!hideMobileNav ? (
          <div className="min-[900px]:hidden shrink-0 px-3 pt-1 pb-[max(0.6rem,env(safe-area-inset-bottom))]">
            <nav className="ink-glass ink-border ink-shadow-md rounded-[26px] px-1.5 py-1.5 grid grid-cols-4 gap-1">
              {mobileNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`relative flex flex-col items-center justify-center py-1.5 rounded-[20px] text-[11px] font-extrabold transition-all ${
                      item.active
                        ? "ink-border text-white shadow-xs"
                        : "opacity-75 hover:opacity-100"
                    }`}
                    style={
                      item.active
                        ? { background: "var(--grad-primary)" }
                        : undefined
                    }
                  >
                    <Icon className="h-[18px] w-[18px]" />
                    <span className="mt-0.5 leading-none">{item.label}</span>
                    {item.badge > 0 ? (
                      <span
                        className="absolute top-0.5 right-3 min-w-4 h-4 px-1 rounded-full text-[10px] font-extrabold text-white border border-[var(--ink-border)] flex items-center justify-center"
                        style={{ background: "var(--grad-secondary)" }}
                      >
                        {item.badge > 99 ? "99+" : item.badge}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </nav>
          </div>
        ) : null}
      </div>

      <QrFriendModal open={qrOpen} onClose={() => setQrOpen(false)} />
      <CallOverlay />
      <CookieBanner />

      <InkModal
        open={Boolean(needsKeyRestore && !keyBackupPromptDismissed)}
        onClose={dismissKeyBackupPrompt}
        title="Restore Encrypted Key Vault"
        subtitle="Enter your KRYPT Recovery PIN to unlock encrypted history from other sessions."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleRestore} className="flex flex-col gap-3">
          <div
            className="rounded-2xl ink-border p-3 flex items-start gap-2.5 text-xs"
            style={{ background: "var(--ink-surface-low)" }}
          >
            <ShieldAlert className="h-4 w-4 text-[var(--ink-secondary)] shrink-0 mt-0.5" />
            <span>
              Your private keys are encrypted with PBKDF2-SHA256 +
              XChaCha20-Poly1305. The server never sees your PIN.
            </span>
          </div>

          <input
            type="password"
            value={restorePin}
            onChange={(e) => setRestorePin(e.target.value)}
            placeholder="Enter Recovery PIN (min 4 chars)"
            className="w-full rounded-xl ink-border px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary)]"
            style={{ background: "var(--ink-surface-lowest)" }}
          />

          {restoreErr ? (
            <p className="text-xs font-bold text-[var(--ink-error)]">
              {restoreErr}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <InkButton
              type="button"
              variant="outline"
              size="sm"
              onClick={dismissKeyBackupPrompt}
            >
              Skip for now
            </InkButton>
            <InkButton
              type="submit"
              variant="primary"
              size="sm"
              loading={restoring}
              disabled={restorePin.trim().length < 4}
            >
              <KeyRound className="h-4 w-4" />
              Restore Keys
            </InkButton>
          </div>
        </form>
      </InkModal>
    </div>
  );
}
