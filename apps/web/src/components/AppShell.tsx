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
        (sum, c) => sum + ((c.unreadCount || (c.unread ? 1 : 0)) > 0 ? (c.unreadCount || 1) : 0),
        0
      ),
    [conversations]
  );

  React.useEffect(() => {
    if (authHydrated && !isAuthenticated) {
      router.replace("/login");
    }
  }, [authHydrated, isAuthenticated, router]);

  const navItems = [
    {
      href: "/chats",
      label: "Chats",
      icon: MessageSquare,
      badge: totalUnread,
      active: pathname === "/chats" || pathname?.startsWith("/chats/"),
    },
    {
      href: "/discover",
      label: "Friends",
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
    {
      href: "/settings",
      label: "Settings",
      icon: Settings,
      badge: 0,
      active: pathname === "/settings",
    },
  ];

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
        <div className="flex flex-col items-center gap-4">
          <KryptLogo size="lg" />
          <p className="text-sm font-semibold opacity-75">
            Unlocking encrypted workspace...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-dvh w-full flex flex-col min-[900px]:flex-row overflow-hidden">
      {/* Desktop Persistent Left Rail */}
      <aside
        className="hidden min-[900px]:flex flex-col items-center justify-between w-20 shrink-0 py-5 px-2 border-r-2 border-[var(--ink-border)]"
        style={{ background: "var(--ink-surface-lowest)" }}
      >
        <div className="flex flex-col items-center gap-6 w-full">
          <Link href="/chats" title="KRYPT">
            <KryptLogo size="md" showWordmark={false} />
          </Link>

          <nav className="flex flex-col items-center gap-2.5 w-full">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={item.label}
                  className={`relative w-14 py-2.5 rounded-2xl flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition-all ${
                    item.active
                      ? "ink-border ink-shadow-sm text-white"
                      : "hover:bg-black/5 dark:hover:bg-white/5 opacity-80 hover:opacity-100"
                  }`}
                  style={
                    item.active
                      ? { background: "var(--grad-primary)" }
                      : undefined
                  }
                >
                  <Icon className="h-5 w-5" />
                  <span>{item.label}</span>
                  {item.badge > 0 ? (
                    <span
                      className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full ink-border text-[10px] font-extrabold text-white flex items-center justify-center"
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

        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            title="QR Add Friend"
            className="h-11 w-11 rounded-2xl ink-border ink-shadow-sm flex items-center justify-center hover:-translate-y-0.5 transition-transform cursor-pointer"
            style={{ background: "var(--ink-primary-fixed)" }}
          >
            <QrCode
              className="h-5 w-5"
              style={{ color: "var(--ink-on-primary-fixed)" }}
            />
          </button>

          <button
            type="button"
            onClick={() =>
              setAppearance(settings.appearance === "dark" ? "light" : "dark")
            }
            title="Toggle Light / Dark theme"
            className="h-11 w-11 rounded-2xl ink-border flex items-center justify-center hover:opacity-80 cursor-pointer"
            style={{ background: "var(--ink-surface-low)" }}
          >
            {settings.appearance === "dark" ? (
              <Sun className="h-5 w-5" />
            ) : (
              <Moon className="h-5 w-5" />
            )}
          </button>

          <Link href="/profile" title={profile.name}>
            <InkAvatar
              name={profile.name}
              avatar={profile.avatar}
              online={wsConnected}
              size="md"
            />
          </Link>
        </div>
      </aside>

      {/* Main Column */}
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

        {/* Mobile Bottom Tab Bar (< 900px) */}
        {!hideMobileNav ? (
          <nav
            className="min-[900px]:hidden shrink-0 border-t-2 border-[var(--ink-border)] px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] grid grid-cols-4 gap-1"
            style={{ background: "var(--ink-surface-lowest)" }}
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`relative flex flex-col items-center justify-center py-1.5 rounded-2xl text-[11px] font-bold transition-all ${
                    item.active ? "ink-border text-white" : "opacity-75"
                  }`}
                  style={
                    item.active
                      ? { background: "var(--grad-primary)" }
                      : undefined
                  }
                >
                  <Icon className="h-5 w-5" />
                  <span className="mt-0.5">{item.label}</span>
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
