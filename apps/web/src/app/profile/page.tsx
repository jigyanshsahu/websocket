"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  Ban,
  Camera,
  Check,
  ChevronRight,
  Copy,
  Edit3,
  Loader2,
  Lock,
  MessageSquare,
  QrCode,
  Save,
  ShieldCheck,
  Smartphone,
  Trash2,
} from "lucide-react";
import { AppShell } from "../../components/AppShell";
import { InkAvatar, InkButton, InkModal } from "../../components/InkPrimitives";
import { ProfileQrMatrix } from "../../components/ProfileQrMatrix";
import { buildFriendInviteLink } from "../../services/links";
import { useAppStore } from "../../store/useAppStore";

const AVATAR_PRESETS = ["K", "⚡", "🔮", "🟣", "🦊", "🛰️", "🔐", "🌈"];

export default function ProfilePage() {
  const profile = useAppStore((s) => s.profile);
  const conversations = useAppStore((s) => s.conversations);
  const sessions = useAppStore((s) => s.sessions);
  const blockedUsers = useAppStore((s) => s.blockedUsers);
  const hasKeyBackup = useAppStore((s) => s.hasKeyBackup);
  const wsConnected = useAppStore((s) => s.wsConnected);
  const updateProfile = useAppStore((s) => s.updateProfile);
  const uploadAvatar = useAppStore((s) => s.uploadAvatar);
  const removeAvatar = useAppStore((s) => s.removeAvatar);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarNotice, setAvatarNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [editOpen, setEditOpen] = useState(false);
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

  const verifiedDevicesCount =
    sessions.length || profile.activeSessionsCount || 1;
  const blockedCount = blockedUsers.length || profile.blockedCount || 0;

  const handleAvatarSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAvatarNotice(null);
    if (!/^image\/(jpeg|png|webp|gif)$/i.test(file.type)) {
      setAvatarNotice({
        type: "error",
        text: "Please choose a JPEG, PNG, WebP, or GIF image.",
      });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAvatarNotice({
        type: "error",
        text: "Profile picture must be 5 MB or smaller.",
      });
      return;
    }
    setAvatarBusy(true);
    const res = await uploadAvatar(file, file.type);
    setAvatarBusy(false);
    if (res.ok && res.avatarUrl) {
      setAvatar(res.avatarUrl);
      setAvatarNotice({
        type: "success",
        text: "Profile picture uploaded to Cloudinary!",
      });
    } else {
      setAvatarNotice({
        type: "error",
        text: res.error || "Could not upload profile picture.",
      });
    }
  };

  const handleRemovePhoto = async () => {
    setAvatarNotice(null);
    setAvatarBusy(true);
    const res = await removeAvatar();
    setAvatarBusy(false);
    if (res.ok) {
      setAvatar("");
      setAvatarNotice({ type: "success", text: "Profile picture removed." });
    } else {
      setAvatarNotice({
        type: "error",
        text: res.error || "Could not remove profile picture.",
      });
    }
  };

  const isPhotoAvatar = /^https?:\/\//i.test(profile.avatar || "");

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
      setTimeout(() => {
        setEditOpen(false);
        setNotice(null);
      }, 600);
    } else {
      setNotice({
        type: "error",
        text: res.error || "Could not update profile",
      });
    }
  };

  return (
    <AppShell>
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 lg:px-12 py-6 lg:py-10">
        <div className="max-w-5xl mx-auto flex flex-col gap-8">
          {/* Stitch Page Heading */}
          <header className="flex items-center justify-between gap-4">
            <h1 className="font-display text-3xl sm:text-[40px] font-extrabold tracking-[-0.02em] leading-tight text-[var(--ink-on-surface)]">
              Profile.
            </h1>
            <div className="inline-flex items-center gap-2 bg-[var(--ink-secondary-fixed)] text-[var(--ink-on-secondary-fixed-variant)] px-4 py-2 rounded-full">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  wsConnected
                    ? "bg-[var(--ink-secondary-container)]"
                    : "bg-amber-500"
                }`}
              />
              <span className="font-display font-bold text-xs">
                {wsConnected ? "Active Now" : "Syncing"}
              </span>
            </div>
          </header>

          {/* Stitch Borderless White Hero Profile Card */}
          <section className="bg-[var(--ink-surface-lowest)] rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6 min-w-0">
              <div className="relative shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(e) => void handleAvatarSelected(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={avatarBusy}
                  title="Upload profile picture"
                  className="w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden flex items-center justify-center relative group cursor-pointer"
                >
                  <InkAvatar
                    name={profile.name}
                    avatar={profile.avatar}
                    online={false}
                    size="xl"
                  />
                  <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                    {avatarBusy ? (
                      <Loader2 className="h-6 w-6 animate-spin" />
                    ) : (
                      <Camera className="h-6 w-6" />
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={avatarBusy}
                  aria-label="Upload profile picture"
                  className="absolute bottom-1 right-1 w-8 h-8 rounded-full bg-[var(--ink-primary-container)] text-white ring-4 ring-[var(--ink-surface-lowest)] flex items-center justify-center cursor-pointer hover:bg-[var(--ink-primary)] transition-colors"
                  title="Upload photo to Cloudinary"
                >
                  {avatarBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              <div className="flex flex-col gap-2 min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="font-display text-2xl sm:text-[28px] font-bold text-[var(--ink-on-surface)] truncate">
                    {profile.name}
                  </h2>
                  <span className="inline-flex items-center gap-1.5 bg-[var(--ink-primary-fixed)] text-[var(--ink-on-primary-fixed-variant)] px-3 py-1 rounded-full font-display font-bold text-[11px]">
                    <BadgeCheck className="h-3.5 w-3.5" />
                    <span>Verified</span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-bold text-sm text-[var(--ink-primary)]">
                    @{cleanUsername}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(`@${cleanUsername}`);
                      setCopiedHandle(true);
                      setTimeout(() => setCopiedHandle(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 bg-[var(--ink-surface-low)] hover:bg-[var(--ink-surface-container)] text-[var(--ink-on-surface-variant)] px-3.5 py-1.5 rounded-full font-display font-bold text-xs transition-colors cursor-pointer"
                  >
                    {copiedHandle ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {copiedHandle ? "Copied!" : `Copy @${cleanUsername}`}
                    </span>
                  </button>
                </div>

                <p className="text-sm sm:text-base text-[var(--ink-on-surface-variant)] max-w-xl mt-0.5 leading-relaxed">
                  {profile.bio || "End-to-end encrypted messaging on KRYPT."}
                </p>
                {avatarNotice ? (
                  <p
                    className={`text-xs font-bold mt-1 ${
                      avatarNotice.type === "success"
                        ? "text-emerald-600"
                        : "text-[var(--ink-error)]"
                    }`}
                  >
                    {avatarNotice.text}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="shrink-0 self-stretch md:self-center">
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="w-full md:w-auto inline-flex items-center justify-center gap-2 bg-[var(--ink-primary-container)] hover:bg-[var(--ink-primary)] text-white px-6 py-3.5 rounded-full font-display font-bold text-sm transition-colors cursor-pointer"
              >
                <Edit3 className="h-4 w-4" />
                <span>Edit Profile</span>
              </button>
            </div>
          </section>

          {/* Stitch 2-Column Grid: Privacy & Security + Account Stats */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 pb-8">
            {/* Left Column: Privacy & Security Quick-Access Cards */}
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between px-1">
                <h3 className="font-display text-xl font-bold text-[var(--ink-on-surface)]">
                  Privacy &amp; Security
                </h3>
                <span className="font-display font-bold text-xs text-[var(--ink-primary)]">
                  Protected
                </span>
              </div>

              <Link
                href="/settings"
                className="bg-[var(--ink-surface-lowest)] hover:bg-[var(--ink-surface-low)] rounded-2xl p-6 flex items-center justify-between gap-4 transition-colors"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-12 h-12 rounded-xl bg-[var(--ink-primary-fixed)] text-[var(--ink-on-primary-fixed-variant)] flex items-center justify-center shrink-0">
                    <ShieldCheck className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display font-bold text-[17px] text-[var(--ink-on-surface)]">
                      E2EE Keys
                    </div>
                    <div className="text-sm text-[var(--ink-on-surface-variant)] truncate">
                      Active across {verifiedDevicesCount} device
                      {verifiedDevicesCount === 1 ? "" : "s"} · X3DH + Ratchet
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 text-[var(--ink-on-surface-variant)] shrink-0" />
              </Link>

              <Link
                href="/settings"
                className="bg-[var(--ink-surface-lowest)] hover:bg-[var(--ink-surface-low)] rounded-2xl p-6 flex items-center justify-between gap-4 transition-colors"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-12 h-12 rounded-xl bg-[var(--ink-secondary-fixed)] text-[var(--ink-on-secondary-fixed-variant)] flex items-center justify-center shrink-0">
                    <Lock className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display font-bold text-[17px] text-[var(--ink-on-surface)]">
                      Recovery Key Backup
                    </div>
                    <div className="text-sm text-[var(--ink-on-surface-variant)] truncate">
                      {hasKeyBackup
                        ? "PBKDF2 encrypted vault ready"
                        : "Set a PIN in Settings to back up keys"}
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center bg-[var(--ink-secondary-fixed)] text-[var(--ink-on-secondary-fixed-variant)] px-3 py-1 rounded-full font-display font-bold text-[11px] shrink-0">
                  {hasKeyBackup ? "Enabled" : "Set up"}
                </span>
              </Link>

              <Link
                href="/settings"
                className="bg-[var(--ink-surface-lowest)] hover:bg-[var(--ink-surface-low)] rounded-2xl p-6 flex items-center justify-between gap-4 transition-colors"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-12 h-12 rounded-xl bg-[var(--ink-tertiary-fixed)] text-[var(--ink-on-tertiary-fixed-variant)] flex items-center justify-center shrink-0">
                    <Ban className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display font-bold text-[17px] text-[var(--ink-on-surface)]">
                      Blocked Users
                    </div>
                    <div className="text-sm text-[var(--ink-on-surface-variant)] truncate">
                      {blockedCount} account{blockedCount === 1 ? "" : "s"}{" "}
                      currently blocked
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 text-[var(--ink-on-surface-variant)] shrink-0" />
              </Link>
            </div>

            {/* Right Column: Account Stats + Shareable QR Friend Card */}
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between px-1">
                <h3 className="font-display text-xl font-bold text-[var(--ink-on-surface)]">
                  Account Stats
                </h3>
                <span className="font-display font-bold text-xs text-[var(--ink-on-surface-variant)]">
                  Live Workspace
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4 flex-1">
                <div className="bg-[var(--ink-surface-lowest)] rounded-2xl p-6 flex flex-col justify-between gap-4">
                  <div className="w-10 h-10 rounded-xl bg-[var(--ink-primary-fixed)] text-[var(--ink-on-primary-fixed-variant)] flex items-center justify-center">
                    <MessageSquare className="h-5 w-5" />
                  </div>
                  <div className="flex flex-col">
                    <span className="font-display text-4xl font-extrabold text-[var(--ink-on-surface)]">
                      {conversations.length}
                    </span>
                    <span className="text-sm text-[var(--ink-on-surface-variant)]">
                      Active Chats
                    </span>
                  </div>
                </div>

                <div className="bg-[var(--ink-surface-lowest)] rounded-2xl p-6 flex flex-col justify-between gap-4">
                  <div className="w-10 h-10 rounded-xl bg-[var(--ink-secondary-fixed)] text-[var(--ink-on-secondary-fixed-variant)] flex items-center justify-center">
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <div className="flex flex-col">
                    <span className="font-display text-4xl font-extrabold text-[var(--ink-on-surface)]">
                      {verifiedDevicesCount}
                    </span>
                    <span className="text-sm text-[var(--ink-on-surface-variant)]">
                      Verified Devices
                    </span>
                  </div>
                </div>

                {/* Bottom Full-Width Shareable Friend QR Card */}
                <div className="col-span-2 bg-[var(--ink-surface-low)] rounded-2xl p-5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-20 h-20 rounded-xl bg-white p-1.5 shrink-0 flex items-center justify-center overflow-hidden">
                      <ProfileQrMatrix value={inviteUrl} size={68} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-display font-bold text-base text-[var(--ink-on-surface)]">
                        <QrCode className="h-4 w-4 text-[var(--ink-primary)] shrink-0" />
                        <span className="truncate">Share Friend QR</span>
                      </div>
                      <p className="text-xs text-[var(--ink-on-surface-variant)] mt-0.5 line-clamp-2">
                        Anyone with KRYPT can scan this or open your invite link
                        to connect.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(inviteUrl);
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--ink-primary-fixed)] text-[var(--ink-on-primary-fixed-variant)] hover:opacity-90 font-display font-bold text-xs shrink-0 cursor-pointer"
                  >
                    {copiedLink ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedLink ? "Copied" : "Copy Link"}</span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Edit Profile Modal (preserves full live editing + avatar picker) */}
      <InkModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Profile"
        subtitle="Update your display name, @username, bio, and avatar glyph."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSave} className="flex flex-col gap-4">
          {/* Cloudinary Photo Upload Row */}
          <div className="rounded-2xl bg-[var(--ink-surface-low)] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <InkAvatar name={name || profile.name} avatar={avatar} size="md" />
              <div className="min-w-0">
                <p className="font-display font-bold text-sm text-[var(--ink-on-surface)]">
                  Profile Photo
                </p>
                <p className="text-xs text-[var(--ink-on-surface-variant)]">
                  Stored on Cloudinary · JPEG, PNG, WebP, GIF (max 5 MB)
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--ink-primary-container)] text-white font-display font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                {avatarBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Camera className="h-3.5 w-3.5" />
                )}
                <span>{avatarBusy ? "Uploading..." : "Upload Photo"}</span>
              </button>
              {isPhotoAvatar ? (
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={() => void handleRemovePhoto()}
                  aria-label="Remove profile photo"
                  className="h-8 w-8 rounded-full bg-[var(--ink-tertiary-fixed)] text-[var(--ink-tertiary)] flex items-center justify-center cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          <div>
            <span className="block font-display font-bold text-xs text-[var(--ink-primary)] mb-2">
              Or Quick Avatar Glyph
            </span>
            <div className="flex flex-wrap gap-2">
              {AVATAR_PRESETS.map((glyph) => {
                const selected = avatar === glyph;
                return (
                  <button
                    key={glyph}
                    type="button"
                    onClick={() => setAvatar(glyph)}
                    className={`h-10 w-10 rounded-xl text-base flex items-center justify-center cursor-pointer transition-colors ${
                      selected
                        ? "ring-2 ring-[var(--ink-primary-container)] bg-[var(--ink-primary-fixed)]"
                        : "bg-[var(--ink-surface-low)] hover:bg-[var(--ink-surface-container)]"
                    }`}
                  >
                    {glyph}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-display font-bold text-xs text-[var(--ink-on-surface-variant)] mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full rounded-xl bg-[var(--ink-surface-low)] px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary-container)]"
              />
            </div>
            <div>
              <label className="block font-display font-bold text-xs text-[var(--ink-on-surface-variant)] mb-1">
                @Username
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value.replace(/^@/, ""))}
                required
                className="w-full rounded-xl bg-[var(--ink-surface-low)] px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary-container)]"
              />
            </div>
          </div>

          <div>
            <label className="block font-display font-bold text-xs text-[var(--ink-on-surface-variant)] mb-1">
              Bio
            </label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell friends what you're up to..."
              className="w-full rounded-xl bg-[var(--ink-surface-low)] px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary-container)] resize-none"
            />
          </div>

          {notice ? (
            <p
              className={`text-xs font-bold ${
                notice.type === "success"
                  ? "text-emerald-600"
                  : "text-[var(--ink-error)]"
              }`}
            >
              {notice.text}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <InkButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setEditOpen(false)}
            >
              Cancel
            </InkButton>
            <InkButton
              type="submit"
              variant="primary"
              size="sm"
              loading={saving}
            >
              <Save className="h-4 w-4" />
              Save Changes
            </InkButton>
          </div>
        </form>
      </InkModal>
    </AppShell>
  );
}
