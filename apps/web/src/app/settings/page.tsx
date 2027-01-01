"use client";

import React, { useEffect, useState } from "react";
import {
  Ban,
  Bell,
  CheckCircle2,
  KeyRound,
  Laptop,
  LogOut,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
} from "lucide-react";
import { AppShell } from "../../components/AppShell";
import {
  InkBadge,
  InkButton,
  InkToggle,
} from "../../components/InkPrimitives";
import { useAppStore } from "../../store/useAppStore";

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

  useEffect(() => {
    void loadSessions();
    void loadBlockedUsers();
  }, [loadSessions, loadBlockedUsers]);

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg(null);
    setPinBusy(true);
    const res = await setupKeyBackupPin(pinInput.trim());
    setPinBusy(false);
    if (res.ok) {
      setPinInput("");
      setPinMsg({
        type: "ok",
        text: "Encrypted Recovery Key Backup saved securely.",
      });
    } else {
      setPinMsg({
        type: "err",
        text: res.error || "Failed to save backup",
      });
    }
  };

  return (
    <AppShell>
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="max-w-5xl mx-auto flex flex-col gap-6">
          {/* Stitch Editorial Header */}
          <div className="flex flex-col min-[900px]:flex-row min-[900px]:items-end justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <InkBadge tone="primary" inked>
                  Preferences
                </InkBadge>
                <InkBadge
                  tone="secondary"
                  inked
                  className="min-[900px]:hidden -rotate-2"
                >
                  Zap!
                </InkBadge>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight">
                <span className="min-[900px]:hidden">Settings.</span>
                <span className="hidden min-[900px]:inline">
                  Settings &amp; Privacy.
                </span>
              </h1>
              <p className="text-xs sm:text-sm opacity-75">
                Customize your KRYPT look, alerts, E2EE vault backup, and linked
                devices.
              </p>
            </div>

            <div
              className="hidden min-[900px]:inline-flex items-center gap-2 px-4 py-2 rounded-full ink-border ink-shadow-sm text-xs font-extrabold text-white shrink-0"
              style={{ background: "var(--grad-primary)" }}
            >
              <CheckCircle2 className="h-4 w-4" />
              Synced automatically
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Column: Visual Theme Picker + Privacy + Alerts */}
            <div className="lg:col-span-6 flex flex-col gap-5">
              {/* Appearance Visual Preview Cards (Stitch) */}
              <section className="rounded-3xl ink-border ink-shadow-sm ink-glass p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--ink-primary)]">
                    Appearance
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setAppearance("light")}
                    className={`rounded-2xl p-3 text-left transition-all cursor-pointer ${
                      settings.appearance === "light"
                        ? "ink-border ink-shadow-sm ring-2 ring-[var(--ink-primary)]"
                        : "border-2 border-[var(--ink-outline-variant)] opacity-80 hover:opacity-100"
                    }`}
                    style={{ background: "#fbf9f8", color: "#1b1c1c" }}
                  >
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-black">
                        <Sun className="h-3.5 w-3.5 text-[#821bb9]" />
                        InkPop Light
                      </span>
                      {settings.appearance === "light" ? (
                        <span className="h-2.5 w-2.5 rounded-full bg-[#821bb9]" />
                      ) : null}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <div className="h-3 w-3/4 rounded-full bg-[#eae8e7]" />
                      <div
                        className="h-3 w-2/3 self-end rounded-full"
                        style={{
                          background:
                            "linear-gradient(135deg, #821bb9 0%, #c04dff 100%)",
                        }}
                      />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAppearance("dark")}
                    className={`rounded-2xl p-3 text-left transition-all cursor-pointer ${
                      settings.appearance === "dark"
                        ? "ink-border ink-shadow-sm ring-2 ring-[var(--ink-primary)]"
                        : "border-2 border-[var(--ink-outline-variant)] opacity-80 hover:opacity-100"
                    }`}
                    style={{ background: "#141216", color: "#f4eff7" }}
                  >
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-black">
                        <Moon className="h-3.5 w-3.5 text-[#c04dff]" />
                        InkPop Night
                      </span>
                      {settings.appearance === "dark" ? (
                        <span className="h-2.5 w-2.5 rounded-full bg-[#c04dff]" />
                      ) : null}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <div className="h-3 w-3/4 rounded-full bg-[#26222b]" />
                      <div
                        className="h-3 w-2/3 self-end rounded-full"
                        style={{
                          background:
                            "linear-gradient(135deg, #9d3ad4 0%, #7c3aed 100%)",
                        }}
                      />
                    </div>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-4 pt-2 border-t border-[var(--ink-outline-variant)]">
                  <div>
                    <div className="text-sm font-bold flex items-center gap-1.5">
                      <Bell className="h-3.5 w-3.5" />
                      Background Web Push
                    </div>
                    <div className="text-xs opacity-70">
                      Receive push alerts via Service Worker even when closed
                    </div>
                  </div>
                  <InkToggle
                    checked={browserNotificationsEnabled}
                    label="Toggle Web Push notifications"
                    onChange={() => void toggleBrowserNotifications()}
                  />
                </div>
              </section>

              {/* Privacy Controls */}
              <section className="rounded-3xl ink-border ink-shadow-sm ink-glass p-5 flex flex-col gap-4">
                <h2 className="font-display text-base font-extrabold flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[var(--ink-primary)]" />
                  Privacy Controls
                </h2>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-bold">Read Receipts</div>
                    <div className="text-xs opacity-70">
                      Let contacts know when you have opened their messages
                    </div>
                  </div>
                  <InkToggle
                    checked={settings.readReceipts}
                    label="Toggle read receipts"
                    onChange={toggleReadReceipts}
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-bold">
                      Notification Previews
                    </div>
                    <div className="text-xs opacity-70">
                      Include sender and snippet in foreground alerts
                    </div>
                  </div>
                  <InkToggle
                    checked={settings.messagePreviews}
                    label="Toggle message previews"
                    onChange={toggleMessagePreviews}
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-sm font-bold">
                      SSRF-Safe Link Previews
                    </div>
                    <div className="text-xs opacity-70">
                      Fetch sanitized metadata and embed inside E2EE payloads
                    </div>
                  </div>
                  <InkToggle
                    checked={settings.linkPreviews}
                    label="Toggle link previews"
                    onChange={toggleLinkPreviews}
                  />
                </div>
              </section>
            </div>

            {/* Right Column: Key Vault, Devices, Blocked, Account */}
            <div className="lg:col-span-6 flex flex-col gap-5">
              {/* Key Backup Vault */}
              <section className="rounded-3xl ink-border ink-shadow-sm ink-glass p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-extrabold flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[var(--ink-secondary)]" />
                    Zero-Knowledge Key Backup
                  </h2>
                  <InkBadge tone={hasKeyBackup ? "success" : "warning"}>
                    {hasKeyBackup
                      ? "Backup Active"
                      : e2eeReady
                      ? "Not Backed Up"
                      : "Initializing"}
                  </InkBadge>
                </div>
                <p className="text-xs opacity-75">
                  Encrypt your browser&apos;s X25519 + Ed25519 keys with a PIN
                  using PBKDF2-SHA256 (100k rounds) so you can unlock history on
                  new devices.
                </p>
                <form onSubmit={handleSavePin} className="flex gap-2">
                  <input
                    type="password"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="New Recovery PIN (min 4 chars)"
                    className="flex-1 min-w-0 rounded-xl ink-border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary)]"
                    style={{ background: "var(--ink-surface-lowest)" }}
                  />
                  <InkButton
                    type="submit"
                    variant="primary"
                    size="sm"
                    loading={pinBusy}
                    disabled={pinInput.trim().length < 4}
                  >
                    Save Backup
                  </InkButton>
                </form>
                {pinMsg ? (
                  <p
                    className="text-xs font-bold"
                    style={{
                      color:
                        pinMsg.type === "ok" ? "#166534" : "var(--ink-error)",
                    }}
                  >
                    {pinMsg.text}
                  </p>
                ) : null}
              </section>

              {/* Linked Sessions */}
              <section className="rounded-3xl ink-border ink-shadow-sm ink-glass p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h2 className="font-display text-base font-extrabold flex items-center gap-2">
                    <Laptop className="h-4 w-4 text-[var(--ink-primary)]" />
                    Active Devices ({sessions.length})
                  </h2>
                  <div className="flex items-center gap-2">
                    <InkButton
                      size="sm"
                      variant="outline"
                      onClick={() => void loadSessions()}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Refresh
                    </InkButton>
                    {sessions.length > 1 ? (
                      <InkButton
                        size="sm"
                        variant="danger"
                        onClick={() => void revokeOtherSessions()}
                      >
                        Revoke Others
                      </InkButton>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-2xl ink-border px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                      style={{ background: "var(--ink-surface-lowest)" }}
                    >
                      <div className="min-w-0">
                        <div className="font-bold truncate flex items-center gap-2">
                          <span>{s.userAgent || "Browser / App Session"}</span>
                          {s.isCurrent ? (
                            <InkBadge tone="success">Current</InkBadge>
                          ) : null}
                        </div>
                        <div className="opacity-70 mt-0.5">
                          {s.deviceLabel || "Browser"} • Last active{" "}
                          {new Date(s.lastSeenAt).toLocaleString()}
                        </div>
                      </div>
                      {!s.isCurrent ? (
                        <InkButton
                          size="sm"
                          variant="outline"
                          onClick={() => void revokeSession(s.id)}
                        >
                          Revoke
                        </InkButton>
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>

              {/* Blocked Users */}
              {blockedUsers.length > 0 ? (
                <section className="rounded-3xl ink-border ink-shadow-sm ink-glass p-5 flex flex-col gap-3">
                  <h2 className="font-display text-base font-extrabold flex items-center gap-2">
                    <Ban className="h-4 w-4 text-[var(--ink-error)]" />
                    Blocked Users ({blockedUsers.length})
                  </h2>
                  <div className="flex flex-col gap-2">
                    {blockedUsers.map((u) => (
                      <div
                        key={u.id}
                        className="rounded-2xl ink-border px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                        style={{ background: "var(--ink-surface-lowest)" }}
                      >
                        <div>
                          <span className="font-bold">{u.name}</span>{" "}
                          <span className="opacity-70">
                            @{u.username.replace(/^@+/, "")}
                          </span>
                        </div>
                        <InkButton
                          size="sm"
                          variant="outline"
                          onClick={() => void unblockUser(u.id)}
                        >
                          Unblock
                        </InkButton>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              {/* Danger / Account Actions */}
              <section className="rounded-3xl ink-border ink-shadow-sm ink-glass p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-display font-extrabold text-sm">
                    Session &amp; Local Data
                  </div>
                  <div className="text-xs opacity-70">
                    Sign out or wipe IndexedDB cache and local cookies.
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <InkButton
                    size="sm"
                    variant="outline"
                    onClick={resetCookies}
                  >
                    <Trash2 className="h-4 w-4" />
                    Reset Local Cache
                  </InkButton>
                  <InkButton
                    size="sm"
                    variant="danger"
                    onClick={() => void logout()}
                  >
                    <LogOut className="h-4 w-4" />
                    Sign Out
                  </InkButton>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
