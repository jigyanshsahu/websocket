"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import QRCode from "qrcode";
import {
  Camera,
  Check,
  Copy,
  Download,
  ImagePlus,
  QrCode,
  ScanLine,
  UserPlus,
} from "lucide-react";
import {
  buildFriendInviteLink,
  extractConnectUsernameFromQr,
} from "../services/links";
import { useAppStore } from "../store/useAppStore";
import { InkAvatar, InkButton, InkModal } from "./InkPrimitives";
import { ProfileQrMatrix } from "./ProfileQrMatrix";

export function QrFriendModal({
  open,
  onClose,
  initialTab = "my-qr",
}: {
  open: boolean;
  onClose: () => void;
  initialTab?: "my-qr" | "scan";
}) {
  const profile = useAppStore((s) => s.profile);
  const sendConnectionRequestByUsername = useAppStore(
    (s) => s.sendConnectionRequestByUsername
  );

  const [tab, setTab] = useState<"my-qr" | "scan">(initialTab);
  const [copied, setCopied] = useState(false);
  const [manualInput, setManualInput] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const inviteUrl = buildFriendInviteLink(
    profile.username,
    typeof window !== "undefined" ? window.location.origin : "https://krypt.app"
  );

  const stopCamera = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  }, []);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setScanFeedback(null);
    } else {
      stopCamera();
    }
  }, [open, initialTab, stopCamera]);

  useEffect(() => {
    if (tab !== "scan") {
      stopCamera();
    }
  }, [tab, stopCamera]);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const handleDecodedPayload = useCallback(
    async (raw: string) => {
      const username = extractConnectUsernameFromQr(raw);
      if (!username) {
        setScanFeedback({
          type: "error",
          text: "Could not find a valid KRYPT @username or invite link in that input.",
        });
        return;
      }

      if (
        username.toLowerCase() === profile.username.replace(/^@/, "").toLowerCase()
      ) {
        setScanFeedback({
          type: "info",
          text: "That is your own KRYPT friend code.",
        });
        return;
      }

      stopCamera();
      setSubmitting(true);
      setScanFeedback({
        type: "info",
        text: `Sending friend request to @${username}...`,
      });

      const res = await sendConnectionRequestByUsername(username);
      setSubmitting(false);

      if (res.ok) {
        setScanFeedback({
          type: "success",
          text:
            res.status === "accepted"
              ? `You and @${username} are now connected!`
              : `Friend request sent to @${username}!`,
        });
        setManualInput("");
      } else {
        setScanFeedback({
          type: "error",
          text: res.error || `Failed to connect with @${username}.`,
        });
      }
    },
    [profile.username, sendConnectionRequestByUsername, stopCamera]
  );

  const startCamera = async () => {
    setScanFeedback(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setScanFeedback({
        type: "error",
        text: "Camera access requires a secure browser context (HTTPS or localhost). Use image upload or @username instead.",
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      setScanning(true);

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      });

      timerRef.current = setInterval(() => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas || video.readyState < 2) return;
        const w = video.videoWidth;
        const h = video.videoHeight;
        if (!w || !h) return;
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const code = jsQR(imgData.data, w, h);
        if (code?.data) {
          void handleDecodedPayload(code.data);
        }
      }, 200);
    } catch {
      setScanFeedback({
        type: "error",
        text: "Unable to open camera. Grant camera permission or upload a QR image below.",
      });
    }
  };

  const handleUploadQrImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current || document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, img.width, img.height);
        const decoded = jsQR(data.data, img.width, img.height);
        if (decoded?.data) {
          void handleDecodedPayload(decoded.data);
        } else {
          setScanFeedback({
            type: "error",
            text: "No QR code detected in the selected image.",
          });
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const copyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const downloadQrPng = async () => {
    try {
      const url = await QRCode.toDataURL(inviteUrl, {
        width: 512,
        margin: 2,
        color: { dark: "#171815", light: "#ffffff" },
      });
      const a = document.createElement("a");
      a.href = url;
      a.download = `krypt-${profile.username || "friend"}-qr.png`;
      a.click();
    } catch {
      // Ignore
    }
  };

  return (
    <InkModal
      open={open}
      onClose={onClose}
      title="QR Add Friend"
      subtitle="Share your ISO 18004 friend pass or scan someone else's code."
    >
      <div className="flex flex-col gap-4">
        <div
          className="grid grid-cols-2 gap-2 p-1 rounded-2xl ink-border"
          style={{ background: "var(--ink-surface-low)" }}
        >
          <button
            type="button"
            onClick={() => setTab("my-qr")}
            className="flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            style={
              tab === "my-qr"
                ? { background: "var(--grad-primary)", color: "var(--ink-on-primary)" }
                : { color: "var(--ink-on-surface)" }
            }
          >
            <QrCode className="h-4 w-4" />
            My QR Code
          </button>
          <button
            type="button"
            onClick={() => setTab("scan")}
            className="flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            style={
              tab === "scan"
                ? { background: "var(--grad-primary)", color: "var(--ink-on-primary)" }
                : { color: "var(--ink-on-surface)" }
            }
          >
            <ScanLine className="h-4 w-4" />
            Scan / Connect
          </button>
        </div>

        {tab === "my-qr" ? (
          <div className="flex flex-col items-center gap-4 py-2">
            <div className="flex items-center gap-3">
              <InkAvatar
                name={profile.name}
                avatar={profile.avatar}
                online={true}
                size="md"
              />
              <div>
                <div className="font-display font-extrabold text-base">
                  {profile.name}
                </div>
                <div className="text-xs font-bold text-[var(--ink-primary)]">
                  @{profile.username}
                </div>
              </div>
            </div>

            <ProfileQrMatrix
              value={inviteUrl}
              size={200}
              label="Scan with KRYPT or phone camera"
            />

            <div
              className="w-full rounded-xl ink-border px-3 py-2 text-xs font-mono truncate opacity-85"
              style={{ background: "var(--ink-surface-low)" }}
            >
              {inviteUrl}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 w-full">
              <InkButton
                variant="primary"
                size="sm"
                className="flex-1"
                onClick={copyInviteLink}
              >
                {copied ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copied ? "Copied Link" : "Copy Invite Link"}
              </InkButton>
              <InkButton
                variant="outline"
                size="sm"
                onClick={downloadQrPng}
              >
                <Download className="h-4 w-4" />
                Save PNG
              </InkButton>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleUploadQrImage}
            />

            {scanning ? (
              <div className="relative rounded-2xl ink-border overflow-hidden bg-black aspect-square max-h-64 mx-auto w-full">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                  <div className="h-40 w-40 rounded-2xl border-2 border-white/90 shadow-[0_0_0_9999px_var(--ink-scrim)]" />
                </div>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="absolute bottom-3 right-3 px-3 py-1 rounded-full text-xs font-bold bg-black/75 text-white border border-white/40 cursor-pointer"
                >
                  Stop camera
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <InkButton
                  variant="primary"
                  size="md"
                  onClick={startCamera}
                  className="w-full"
                >
                  <Camera className="h-4 w-4" />
                  Scan with Camera
                </InkButton>
                <InkButton
                  variant="outline"
                  size="md"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full"
                >
                  <ImagePlus className="h-4 w-4" />
                  Upload QR Image
                </InkButton>
              </div>
            )}

            <div className="border-t border-[var(--ink-outline-variant)] pt-3">
              <label className="block text-xs font-bold mb-1.5 opacity-80">
                Or paste @username / invite URL
              </label>
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleDecodedPayload(manualInput);
                }}
              >
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="@friend or https://...?connect=friend"
                  className="flex-1 rounded-xl ink-border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-primary)]"
                  style={{ background: "var(--ink-surface-lowest)" }}
                />
                <InkButton
                  type="submit"
                  variant="secondary"
                  loading={submitting}
                  disabled={!manualInput.trim()}
                >
                  <UserPlus className="h-4 w-4" />
                  Add
                </InkButton>
              </form>
            </div>

            {scanFeedback ? (
              <div
                className="rounded-xl ink-border px-3 py-2.5 text-xs font-bold"
                style={{
                  background:
                    scanFeedback.type === "success"
                      ? "var(--ink-success-bg)"
                      : scanFeedback.type === "error"
                      ? "var(--ink-error-container)"
                      : "var(--ink-primary-fixed)",
                  color:
                    scanFeedback.type === "success"
                      ? "var(--ink-success-ink)"
                      : scanFeedback.type === "error"
                      ? "var(--ink-on-error-container)"
                      : "var(--ink-on-primary-fixed)",
                }}
              >
                {scanFeedback.text}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </InkModal>
  );
}
