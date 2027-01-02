"use client";

import React, { useEffect, useState } from "react";
import {
  Ban,
  Bell,
  Check,
  CheckCircle2,
  ChevronRight,
  Contrast,
  KeyRound,
  Laptop,
  LogOut,
  Moon,
  Palette,
  RefreshCw,
  Shield,
  Sun,
  Trash2,
  UserCog,
} from "lucide-react";
import { AppShell } from "../../components/AppShell";
import { InkModal } from "../../components/InkPrimitives";
import { useAppStore } from "../../store/useAppStore";

function StitchToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full p-1 transition-colors duration-200 ${
        checked
          ? "bg-[var(--ink-primary-container)]"
          : "bg-[var(--ink-surface-high)]"
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 rounded-full transition-transform duration-200 ${
          checked
            ? "translate-x-5 bg-white"
            : "translate-x-0 bg-[var(--ink-on-surface-variant)]"
        }`}
      />
    </button>
  );
}

export default function SettingsPage() {
  const settings = useAppStore((s) => s.settings);
  const sessions = useAppStore((s) => s.sessions);
  const blockedUsers = useAppStore((s) => s.blockedUsers);
  const browserNotificationsEnabled = useAppStore(
    (s) => s.browserNotificationsEnabled
  );
  const hasKeyBackup = useAppStore((s) => s.hasKeyBackup);
  const e2eeReady = useAppStore((s) => s.e2eeReady);

  const setAppearance = useAppStore((s) => s.setAppearance);
  const toggleReadReceipts = useAppStore((s) => s.toggleReadReceipts);
  const toggleMessagePreviews = useAppStore((s) => s.toggleMessagePreviews);
  const toggleLinkPreviews = useAppStore((s) => s.toggleLinkPreviews);
  const toggleBrowserNotifications = useAppStore(
    (s) => s.toggleBrowserNotifications
  );
  const loadSessions = useAppStore((s) => s.loadSessions);
  const revokeSession = useAppStore((s) => s.revokeSession);
  const revokeOtherSessions = useAppStore((s) => s.revokeOtherSessions);
  const loadBlockedUsers = useAppStore((s) => s.loadBlockedUsers);
  const unblockUser = useAppStore((s) => s.unblockUser);
  const setupKeyBackupPin = useAppStore((s) => s.setupKeyBackupPin);
  const resetCookies = useAppStore((s) => s.resetCookies);
  const logout = useAppStore((s) => s.logout);

  const [pinInput, setPinInput] = useState("");
  const [pinBusy, setPinBusy] = useState(false);
  const [pinMsg, setPinMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [blockedOpen, setBlockedOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [themePref, setThemePref] = useState<"light" | "dark" | "system">(
    settings.appearance
  );

  useEffect(() => {
    void loadSessions();
    void loadBlockedUsers();
  }, [loadSessions, loadBlockedUsers]);

  const handleSelectTheme = (mode: "light" | "dark" | "system") => {
    setThemePref(mode);
    if (mode === "system") {
      const prefersDark =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-color-scheme: dark)").matches;
      setAppearance(prefersDark ? "dark" : "light");
    } else {
      setAppearance(mode);
    }
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg(null);
    setPinBusy(true);
    const res = await setupKeyBackupPin(pinInput.trim());
    setPinBusy(false);
    if (res.ok) {
      setPinInput("");
      setPinMsg({ type: "ok", text: "Encrypted key backup saved!" });
    } else {
      setPinMsg({ type: "err", text: res.error || "Could not save PIN" });
    }
  };

  const themeCards: Array<{
    id: "light" | "dark" | "system";
    label: string;
    icon: typeof Sun;
    previewBg: string;
    dotBg: string;
    line1Bg: string;
    line2Bg: string;
  }> = [
    {
      id: "light",
      label: "Light",
      icon: Sun,
      previewBg: "bg-[#fbf8fc]",
      dotBg: "bg-[#7c3aed]",
      line1Bg: "bg-[#eaddff]",
      line2Bg: "bg-[#ffd9e3]",
    },
    {
      id: "dark",
      label: "Dark",
      icon: Moon,
      previewBg: "bg-[#303033]",
      dotBg: "bg-[#d2bbff]",
      line1Bg: "bg-[#7c3aed]",
      line2Bg: "bg-[#dd1880]",
    },
    {
      id: "system",
      label: "System",
      icon: Contrast,
      previewBg: "bg-gradient-to-r from-[#fbf8fc] via-[#fbf8fc] to-[#303033]",
      dotBg: "bg-[#dd1880]",
      line1Bg: "bg-[#eaddff]",
      line2Bg: "bg-[#7c3aed]",
    },
  ];

  return (
    <AppShell>
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 lg:px-12 py-6 lg:py-10">
        <div className="max-w-5xl mx-auto flex flex-col gap-8 pb-8">
          {/* Stitch Page Header */}
          <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <span className="font-display font-bold text-xs text-[var(--ink-primary)] bg-[var(--ink-primary-fixed)] px-3 py-1 rounded-full w-fit">
                Preferences
              </span>
              <h1 className="font-display text-3xl sm:text-[40px] font-extrabold tracking-[-0.02em] leading-tight text-[var(--ink-on-surface)]">
                Settings &amp; Privacy.
              </h1>
              <p className="text-sm sm:text-base text-[var(--ink-on-surface-variant)]">
                Customize your KRYPT look, notifications, and security controls.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--ink-primary-container)] text-white font-display font-bold text-xs w-fit">
              <CheckCircle2 className="h-4 w-4" />
              <span>All changes saved</span>
            </div>
          </header>

          {/* Stitch 2-Column Bento Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Full-Width Appearance Section */}
            <section className="lg:col-span-12 bg-[var(--ink-surface-low)] rounded-2xl p-6 flex flex-col gap-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[var(--ink-primary-fixed)] text-[var(--ink-primary)] flex items-center justify-center shrink-0">
                  <Palette className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-[var(--ink-on-surface)]">
                    Appearance
                  </h2>
                  <p className="text-sm text-[var(--ink-on-surface-variant)]">
                    Pick a theme that matches your vibe.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {themeCards.map((card) => {
                  const Icon = card.icon;
                  const active =
                    themePref === card.id ||
                    (themePref !== "system" &&
                      card.id !== "system" &&
                      settings.appearance === card.id);
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => handleSelectTheme(card.id)}
                      className={`text-left bg-[var(--ink-surface-lowest)] rounded-2xl p-4 transition-colors flex flex-col gap-3 cursor-pointer ${
                        active
                          ? "ring-2 ring-[var(--ink-primary-container)]"
                          : "hover:bg-[var(--ink-surface-container)]"
                      }`}
                    >
                      <div
                        className={`w-full h-24 rounded-xl ${card.previewBg} p-3 flex flex-col justify-between`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2.5 h-2.5 rounded-full ${card.dotBg}`}
                          />
                          <span className="w-12 h-2 rounded-full bg-[var(--ink-outline-variant)]/60" />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <div className={`w-3/4 h-3 rounded-full ${card.line1Bg}`} />
                          <div
                            className={`w-1/2 h-3 rounded-full ${card.line2Bg} self-end`}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Icon
                            className={`h-4 w-4 ${
                              active
                                ? "text-[var(--ink-primary)]"
                                : "text-[var(--ink-on-surface-variant)]"
                            }`}
                          />
                          <span className="font-display font-bold text-sm text-[var(--ink-on-surface)]">
                            {card.label}
                          </span>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center ${
                            active
                              ? "bg-[var(--ink-primary-container)] text-white"
                              : "bg-[var(--ink-surface-high)] text-transparent"
                          }`}
                        >
                          <Check className="h-3 w-3" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Left Column: Notifications & Previews */}
            <section className="lg:col-span-6 bg-[var(--ink-surface-low)] rounded-2xl p-6 flex flex-col gap-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[var(--ink-secondary-fixed)] text-[var(--ink-secondary)] flex items-center justify-center shrink-0">
                  <Bell className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-[var(--ink-on-surface)]">
                    Notifications &amp; Sounds
                  </h2>
                  <p className="text-sm text-[var(--ink-on-surface-variant)]">
                    Control alerts, pings, and previews.
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3 bg-[var(--ink-surface-lowest)] rounded-xl p-4">
                  <div>
                    <p className="font-display font-bold text-sm text-[var(--ink-on-surface)]">
                      Background Web Push
                    </p>
                    <p className="text-xs text-[var(--ink-on-surface-variant)]">
                      Receive push alerts via Service Worker when closed
                    </p>
                  </div>
                  <StitchToggle
                    label="Background Web Push"
                    checked={browserNotificationsEnabled}
                    onChange={() => void toggleBrowserNotifications()}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 bg-[var(--ink-surface-lowest)] rounded-xl p-4">
                  <div>
                    <p className="font-display font-bold text-sm text-[var(--ink-on-surface)]">
                      Message Previews
                    </p>
                    <p className="text-xs text-[var(--ink-on-surface-variant)]">
                      Include sender and snippet in alerts
                    </p>
                  </div>
                  <StitchToggle
                    label="Message Previews"
                    checked={settings.messagePreviews}
                    onChange={() => void toggleMessagePreviews()}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 bg-[var(--ink-surface-lowest)] rounded-xl p-4">
                  <div>
                    <p className="font-display font-bold text-sm text-[var(--ink-on-surface)]">
                      SSRF-Safe Link Previews
                    </p>
                    <p className="text-xs text-[var(--ink-on-surface-variant)]">
                      Fetch sanitized metadata inside E2EE payloads
                    </p>
                  </div>
                  <StitchToggle
                    label="Link Previews"
                    checked={settings.linkPreviews}
                    onChange={() => void toggleLinkPreviews()}
                  />
                </div>
              </div>
            </section>

            {/* Right Column: Privacy & Security */}
            <section className="lg:col-span-6 bg-[var(--ink-surface-low)] rounded-2xl p-6 flex flex-col gap-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[var(--ink-primary-fixed)] text-[var(--ink-primary)] flex items-center justify-center shrink-0">
                  <Shield className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-[var(--ink-on-surface)]">
                    Privacy &amp; Security
                  </h2>
                  <p className="text-sm text-[var(--ink-on-surface-variant)]">
                    Manage visibility and account protection.
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-3 bg-[var(--ink-surface-lowest)] rounded-xl p-4">
                  <div>
                    <p className="font-display font-bold text-sm text-[var(--ink-on-surface)]">
                      Read Receipts
                    </p>
                    <p className="text-xs text-[var(--ink-on-surface-variant)]">
                      Let friends know when you&apos;ve seen a chat
                    </p>
                  </div>
                  <StitchToggle
                    label="Read Receipts"
                    checked={settings.readReceipts}
                    onChange={() => void toggleReadReceipts()}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setDevicesOpen(true)}
                  className="flex items-center justify-between gap-3 bg-[var(--ink-surface-lowest)] hover:bg-[var(--ink-surface-container)] rounded-xl p-4 text-left transition-colors cursor-pointer"
                >
                  <div>
                    <p className="font-display font-bold text-sm text-[var(--ink-on-surface)]">
                      Active Devices
                    </p>
                    <p className="text-xs text-[var(--ink-on-surface-variant)]">
                      Manage linked browser and mobile sessions
                    </p>
                  </div>
                  <span className="font-display font-bold text-xs px-3 py-1.5 rounded-full bg-[var(--ink-secondary-fixed)] text-[var(--ink-on-secondary-fixed)]">
                    {sessions.length} active
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setBackupOpen(true)}
                  className="flex items-center justify-between gap-3 bg-[var(--ink-surface-lowest)] hover:bg-[var(--ink-surface-container)] rounded-xl p-4 text-left transition-colors cursor-pointer"
                >
                  <div>
                    <p className="font-display font-bold text-sm text-[var(--ink-on-surface)]">
                      Zero-Knowledge Key Backup
                    </p>
                    <p className="text-xs text-[var(--ink-on-surface-variant)]">
                      {e2eeReady
                        ? "PBKDF2-SHA256 encrypted recovery vault"
                        : "Initializing browser crypto keys…"}
                    </p>
                  </div>
                  <span className="font-display font-bold text-xs px-3.5 py-1.5 rounded-full bg-[var(--ink-primary-fixed)] text-[var(--ink-on-primary-fixed)]">
                    {hasKeyBackup ? "Enabled" : "Set PIN"}
                  </span>
                </button>
              </div>
            </section>

            {/* Bottom Full-Width Account Actions */}
            <section className="lg:col-span-12 bg-[var(--ink-surface-low)] rounded-2xl p-6 flex flex-col gap-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[var(--ink-tertiary-fixed)] text-[var(--ink-tertiary)] flex items-center justify-center shrink-0">
                  <UserCog className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold text-[var(--ink-on-surface)]">
                    Account
                  </h2>
                  <p className="text-sm text-[var(--ink-on-surface-variant)]">
                    Manage your local data, blocked users, and session.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => setBlockedOpen(true)}
                  className="flex items-center justify-between bg-[var(--ink-surface-lowest)] hover:bg-[var(--ink-surface-container)] rounded-xl p-4 transition-colors text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <Ban className="h-5 w-5 text-[var(--ink-primary)] shrink-0" />
                    <div>
                      <p className="font-display font-bold text-sm text-[var(--ink-on-surface)]">
                        Blocked Users
                      </p>
                      <p className="text-xs text-[var(--ink-on-surface-variant)]">
                        {blockedUsers.length} blocked account
                        {blockedUsers.length === 1 ? "" : "s"}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-[var(--ink-on-surface-variant)]" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    resetCookies();
                    if (typeof window !== "undefined") {
                      window.location.reload();
                    }
                  }}
                  className="flex items-center justify-between bg-[var(--ink-surface-lowest)] hover:bg-[var(--ink-surface-container)] rounded-xl p-4 transition-colors text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <Trash2 className="h-5 w-5 text-[var(--ink-secondary)] shrink-0" />
                    <div>
                      <p className="font-display font-bold text-sm text-[var(--ink-on-surface)]">
                        Reset Local Cache
                      </p>
                      <p className="text-xs text-[var(--ink-on-surface-variant)]">
                        Clear cookies &amp; reload
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-[var(--ink-on-surface-variant)]" />
                </button>

                <button
                  type="button"
                  onClick={() => void logout()}
                  className="flex items-center justify-between bg-[var(--ink-tertiary-fixed)] hover:opacity-90 rounded-xl p-4 transition-opacity text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <LogOut className="h-5 w-5 text-[var(--ink-tertiary)] shrink-0" />
                    <div>
                      <p className="font-display font-bold text-sm text-[var(--ink-on-tertiary-fixed)]">
                        Log Out
                      </p>
                      <p className="text-xs text-[var(--ink-on-tertiary-fixed-variant)]">
                        Sign out of this device
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-[var(--ink-tertiary)]" />
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>

      {/* Key Backup PIN Modal */}
      <InkModal
        open={backupOpen}
        onClose={() => setBackupOpen(false)}
        title="Zero-Knowledge Key Backup"
        subtitle="Encrypt your X25519 + Ed25519 keys with PBKDF2-SHA256 (100k rounds) so you can unlock history on new devices."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSavePin} className="flex flex-col gap-3">
          <input
            type="password"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="New Recovery PIN (min 4 chars)"
            className="w-full rounded-xl bg-[var(--ink-surface-low)] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary-container)]"
          />
          {pinMsg ? (
            <p
              className={`text-xs font-bold ${
                pinMsg.type === "ok"
                  ? "text-emerald-600"
                  : "text-[var(--ink-error)]"
              }`}
            >
              {pinMsg.text}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={pinBusy || pinInput.trim().length < 4}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--ink-primary-container)] text-white px-5 py-3 font-display font-bold text-sm disabled:opacity-50 cursor-pointer"
          >
            <KeyRound className="h-4 w-4" />
            <span>{pinBusy ? "Saving..." : "Save Encrypted Backup"}</span>
          </button>
        </form>
      </InkModal>

      {/* Active Devices Modal */}
      <InkModal
        open={devicesOpen}
        onClose={() => setDevicesOpen(false)}
        title={`Active Devices (${sessions.length})`}
        subtitle="Revoke sessions you no longer recognize."
        maxWidth="max-w-lg"
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void loadSessions()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--ink-surface-low)] text-xs font-display font-bold cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            {sessions.length > 1 ? (
              <button
                type="button"
                onClick={() => void revokeOtherSessions()}
                className="px-3 py-1.5 rounded-full bg-[var(--ink-tertiary-fixed)] text-[var(--ink-tertiary)] text-xs font-display font-bold cursor-pointer"
              >
                Sign out others
              </button>
            ) : null}
          </div>
          {sessions.length === 0 ? (
            <p className="text-xs text-[var(--ink-on-surface-variant)] py-4 text-center">
              No active sessions returned yet.
            </p>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                className="rounded-xl bg-[var(--ink-surface-low)] px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Laptop className="h-4 w-4 text-[var(--ink-primary)] shrink-0" />
                  <div className="min-w-0">
                    <p className="font-display font-bold text-sm truncate">
                      {s.deviceLabel || "Browser Session"}{" "}
                      {s.isCurrent ? "(This device)" : ""}
                    </p>
                    <p className="text-xs text-[var(--ink-on-surface-variant)] truncate">
                      {s.userAgent?.slice(0, 56) || "Active session"}
                    </p>
                  </div>
                </div>
                {!s.isCurrent ? (
                  <button
                    type="button"
                    onClick={() => void revokeSession(s.id)}
                    className="px-3 py-1 rounded-full bg-[var(--ink-tertiary-fixed)] text-[var(--ink-tertiary)] text-xs font-display font-bold cursor-pointer shrink-0"
                  >
                    Revoke
                  </button>
                ) : null}
              </div>
            ))
          )}
        </div>
      </InkModal>

      {/* Blocked Users Modal */}
      <InkModal
        open={blockedOpen}
        onClose={() => setBlockedOpen(false)}
        title={`Blocked Users (${blockedUsers.length})`}
        subtitle="Unblock accounts to allow messages again."
        maxWidth="max-w-md"
      >
        <div className="flex flex-col gap-2.5">
          {blockedUsers.length === 0 ? (
            <p className="text-xs text-[var(--ink-on-surface-variant)] py-6 text-center">
              You haven&apos;t blocked anyone.
            </p>
          ) : (
            blockedUsers.map((u) => (
              <div
                key={u.id}
                className="rounded-xl bg-[var(--ink-surface-low)] px-4 py-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm truncate">
                    {u.name}
                  </div>
                  <div className="text-xs text-[var(--ink-on-surface-variant)] truncate">
                    @{(u.username || "").replace(/^@+/, "")}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void unblockUser(u.id)}
                  className="px-3 py-1.5 rounded-full bg-[var(--ink-primary-fixed)] text-[var(--ink-on-primary-fixed)] text-xs font-display font-bold cursor-pointer"
                >
                  Unblock
                </button>
              </div>
            ))
          )}
        </div>
      </InkModal>
    </AppShell>
  );
}
