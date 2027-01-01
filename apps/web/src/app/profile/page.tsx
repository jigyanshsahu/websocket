"use client";

import React, { useEffect, useState } from "react";
import { Check, Copy, Save, ShieldCheck, Sparkles } from "lucide-react";
import { AppShell } from "../../components/AppShell";
import {
  InkAvatar,
  InkBadge,
  InkButton,
} from "../../components/InkPrimitives";
import { ProfileQrMatrix } from "../../components/ProfileQrMatrix";
import { buildFriendInviteLink } from "../../services/links";
import { useAppStore } from "../../store/useAppStore";

const AVATAR_PRESETS = ["K", "⚡", "🔮", "🟣", "🦊", "🛰️", "🔐", "🌈"];

export default function ProfilePage() {
  const profile = useAppStore((s) => s.profile);
  const sessions = useAppStore((s) => s.sessions);
  const wsConnected = useAppStore((s) => s.wsConnected);
  const updateProfile = useAppStore((s) => s.updateProfile);

  const [name, setName] = useState(profile.name);
  const [username, setUsername] = useState(profile.username);
  const [bio, setBio] = useState(profile.bio || "");
  const [avatar, setAvatar] = useState(profile.avatar || "");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    setName(profile.name);
    setUsername(profile.username);
    setBio(profile.bio || "");
    setAvatar(profile.avatar || "");
  }, [profile]);

  const cleanUsername = (profile.username || "").replace(/^@+/, "");
  const inviteUrl = buildFriendInviteLink(
    cleanUsername,
    typeof window !== "undefined" ? window.location.origin : "https://krypt.app"
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setSaving(true);
    const res = await updateProfile({
      name: name.trim(),
      username: username.trim().replace(/^@/, ""),
      bio: bio.trim(),
      avatar: avatar.trim(),
    });
    setSaving(false);
    if (res.ok) {
      setNotice({ type: "success", text: "Profile updated!" });
    } else {
      setNotice({ type: "error", text: res.error || "Update failed" });
    }
  };

  const copyText = async (val: string, kind: "handle" | "link") => {
    try {
      await navigator.clipboard.writeText(val);
      if (kind === "handle") {
        setCopiedHandle(true);
        setTimeout(() => setCopiedHandle(false), 2000);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      }
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <AppShell>
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="max-w-5xl mx-auto flex flex-col gap-6">
          {/* Stitch Editorial Desktop Header */}
          <div className="flex items-center justify-between gap-4">
            <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight">
              Profile.
            </h1>
            <InkBadge tone="secondary" inked>
              <span
                className={`h-2 w-2 rounded-full ${
                  wsConnected ? "bg-[#eb3b88]" : "bg-amber-500"
                }`}
              />
              {wsConnected ? "Active Now" : "Cached Offline"}
            </InkBadge>
          </div>

          {/* Stitch Frosted Identity Hero Card */}
          <div className="rounded-3xl ink-border ink-shadow-md ink-glass p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4 sm:gap-5 min-w-0">
              <InkAvatar
                name={name || profile.name}
                avatar={avatar}
                online={wsConnected}
                size="xl"
              />
              <div className="min-w-0 flex flex-col gap-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display text-2xl font-black truncate">
                    {profile.name}
                  </h2>
                  <InkBadge tone="primary">
                    <ShieldCheck className="h-3 w-3" />
                    Verified
                  </InkBadge>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-extrabold text-[var(--ink-secondary)]">
                    @{cleanUsername}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText(`@${cleanUsername}`, "handle")}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full ink-border text-[11px] font-bold cursor-pointer"
                    style={{ background: "var(--ink-surface-lowest)" }}
                  >
                    {copiedHandle ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedHandle ? "Copied!" : `Copy @${cleanUsername}`}
                  </button>
                </div>
                <p className="text-xs opacity-75 line-clamp-2 max-w-xl">
                  {profile.bio || "New on KRYPT."}
                </p>
              </div>
            </div>

            <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--ink-outline-variant)]">
              <span className="text-[11px] font-extrabold uppercase tracking-wider opacity-65">
                Verified Devices
              </span>
              <span className="font-display text-xl font-black text-[var(--ink-primary)]">
                {sessions.length || profile.activeSessionsCount || 1}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Edit Identity Form */}
            <form
              onSubmit={handleSave}
              className="lg:col-span-7 rounded-3xl ink-border ink-shadow-md ink-glass p-6 flex flex-col gap-5"
            >
              <div>
                <h3 className="font-display text-lg font-extrabold">
                  Edit Identity
                </h3>
                <p className="text-xs opacity-70 mt-0.5">
                  {profile.email || profile.phone || "Verified account"}
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-primary)] mb-1.5">
                  Quick Avatar Glyph / Emoji
                </label>
                <div className="flex flex-wrap gap-2">
                  {AVATAR_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAvatar(preset)}
                      className={`h-10 w-10 rounded-xl ink-border ink-shadow-sm font-bold flex items-center justify-center cursor-pointer transition-transform hover:-translate-y-0.5 ${
                        avatar === preset
                          ? "ring-2 ring-[var(--ink-primary)]"
                          : ""
                      }`}
                      style={{
                        background:
                          avatar === preset
                            ? "var(--ink-primary-fixed)"
                            : "var(--ink-surface-lowest)",
                      }}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-primary)] mb-1">
                    Display Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl ink-border px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary)]"
                    style={{ background: "var(--ink-surface-lowest)" }}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-primary)] mb-1">
                    @username
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full rounded-xl ink-border px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary)]"
                    style={{ background: "var(--ink-surface-lowest)" }}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-primary)] mb-1">
                  Bio
                </label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Write a short status or PGP/public note..."
                  className="w-full rounded-xl ink-border px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary)] resize-none"
                  style={{ background: "var(--ink-surface-lowest)" }}
                />
              </div>

              {notice ? (
                <div
                  className="rounded-xl ink-border px-3 py-2 text-xs font-bold"
                  style={{
                    background:
                      notice.type === "success"
                        ? "#dcfce7"
                        : "var(--ink-error-container)",
                    color:
                      notice.type === "success"
                        ? "#166534"
                        : "var(--ink-on-error-container)",
                  }}
                >
                  {notice.text}
                </div>
              ) : null}

              <div className="flex justify-end">
                <InkButton type="submit" variant="primary" loading={saving}>
                  <Save className="h-4 w-4" />
                  Save Profile
                </InkButton>
              </div>
            </form>

            {/* Scannable Friend QR Card */}
            <div className="lg:col-span-5 rounded-3xl ink-border ink-shadow-md ink-glass p-6 flex flex-col items-center text-center gap-4">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--ink-secondary)]">
                <Sparkles className="h-3.5 w-3.5" />
                Shareable Friend Card
              </div>

              <ProfileQrMatrix
                value={inviteUrl}
                size={210}
                label={`@${cleanUsername}`}
              />

              <p className="text-xs opacity-75 leading-relaxed">
                Anyone with KRYPT can scan this QR code or open your invite link
                to send a friend request directly.
              </p>

              <InkButton
                variant="secondary"
                size="sm"
                className="w-full"
                onClick={() => void copyText(inviteUrl, "link")}
              >
                {copiedLink ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copiedLink ? "Invite Link Copied" : "Copy Invite Link"}
              </InkButton>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
