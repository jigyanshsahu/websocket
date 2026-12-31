"use client";

import React, { useEffect, useState } from "react";
import { Check, Copy, Save, Sparkles } from "lucide-react";
import { AppShell } from "../../components/AppShell";
import { InkAvatar, InkButton } from "../../components/InkPrimitives";
import { ProfileQrMatrix } from "../../components/ProfileQrMatrix";
import { buildFriendInviteLink } from "../../services/links";
import { useAppStore } from "../../store/useAppStore";

const AVATAR_PRESETS = ["K", "⚡", "🔮", "🟣", "🦊", "🛰️", "🔐", "🌈"];

export default function ProfilePage() {
  const profile = useAppStore((s) => s.profile);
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
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setName(profile.name);
    setUsername(profile.username);
    setBio(profile.bio || "");
    setAvatar(profile.avatar || "");
  }, [profile]);

  const inviteUrl = buildFriendInviteLink(
    profile.username,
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

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore
    }
  };

  return (
    <AppShell>
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Edit Form */}
          <form
            onSubmit={handleSave}
            className="lg:col-span-7 rounded-3xl ink-border ink-shadow-md p-6 flex flex-col gap-5"
            style={{ background: "var(--ink-surface-lowest)" }}
          >
            <div className="flex items-center gap-4">
              <InkAvatar
                name={name || profile.name}
                avatar={avatar}
                online={true}
                size="xl"
              />
              <div>
                <h1 className="font-display text-2xl font-extrabold">
                  Your Identity
                </h1>
                <p className="text-xs opacity-75">
                  {profile.phone || "Phone verified account"}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5">
                Quick Avatar Glyph / Emoji
              </label>
              <div className="flex flex-wrap gap-2">
                {AVATAR_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAvatar(preset)}
                    className={`h-10 w-10 rounded-xl ink-border font-bold flex items-center justify-center cursor-pointer ${
                      avatar === preset ? "ring-2 ring-[var(--ink-primary)]" : ""
                    }`}
                    style={{
                      background:
                        avatar === preset
                          ? "var(--ink-primary-fixed)"
                          : "var(--ink-surface-low)",
                    }}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl ink-border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary)]"
                  style={{ background: "var(--ink-surface-low)" }}
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">
                  @username
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-xl ink-border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary)]"
                  style={{ background: "var(--ink-surface-low)" }}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Bio</label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Write a short status or PGP/public note..."
                className="w-full rounded-xl ink-border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary)] resize-none"
                style={{ background: "var(--ink-surface-low)" }}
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
          <div
            className="lg:col-span-5 rounded-3xl ink-border ink-shadow-md p-6 flex flex-col items-center text-center gap-4"
            style={{ background: "var(--ink-surface-lowest)" }}
          >
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[var(--ink-secondary)]">
              <Sparkles className="h-3.5 w-3.5" />
              Shareable Friend Card
            </div>

            <ProfileQrMatrix
              value={inviteUrl}
              size={210}
              label={`@${profile.username}`}
            />

            <p className="text-xs opacity-75 leading-relaxed">
              Anyone with KRYPT can scan this QR code or open your invite link
              to send a friend request directly.
            </p>

            <InkButton
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={copyLink}
            >
              {copied ? (
                <Check className="h-4 w-4" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              {copied ? "Invite Link Copied" : "Copy Invite Link"}
            </InkButton>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
