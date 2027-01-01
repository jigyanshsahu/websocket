"use client";

import React, { useEffect, useRef } from "react";
import { Loader2, RefreshCw, WifiOff, X } from "lucide-react";

export function KryptLogo({
  size = "md",
  showWordmark = true,
  inked = true,
}: {
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
  inked?: boolean;
}) {
  const iconBox =
    size === "lg"
      ? "h-12 w-12 rounded-2xl"
      : size === "sm"
      ? "h-8 w-8 rounded-xl"
      : "h-10 w-10 rounded-xl";

  const wordSize =
    size === "lg" ? "text-2xl" : size === "sm" ? "text-base" : "text-xl";

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${iconBox} relative overflow-hidden flex items-center justify-center shrink-0 ${
          inked ? "ink-border ink-shadow-sm" : ""
        }`}
        style={{ background: "var(--ink-surface-lowest)" }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/krypt-logo-light.png"
          alt="KRYPT logo"
          className="h-full w-full object-cover scale-[1.16] dark:hidden [.dark_&]:hidden [html[data-theme='dark']_&]:hidden"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/krypt-logo-dark.png"
          alt="KRYPT logo"
          className="h-full w-full object-cover scale-[1.16] hidden [html[data-theme='dark']_&]:block"
        />
      </div>
      {showWordmark ? (
        <div className="flex flex-col leading-none">
          <span
            className={`${wordSize} font-display font-black tracking-tight`}
            style={{ color: "var(--ink-primary)" }}
          >
            KRYPT
          </span>
          {size === "lg" ? (
            <span className="text-[11px] font-bold tracking-widest uppercase opacity-65">
              Zero-Knowledge Chat
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export interface InkButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
}

export function InkButton({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  className = "",
  children,
  style,
  ...rest
}: InkButtonProps) {
  const sizeCls =
    size === "sm"
      ? "px-3 py-1.5 text-xs rounded-xl gap-1.5"
      : size === "lg"
      ? "px-5 py-3 text-base rounded-2xl gap-2"
      : "px-4 py-2.5 text-sm rounded-xl gap-2";

  const variantStyle: React.CSSProperties =
    variant === "primary"
      ? { background: "var(--grad-primary)", color: "#ffffff" }
      : variant === "secondary"
      ? { background: "var(--grad-secondary)", color: "#ffffff" }
      : variant === "danger"
      ? { background: "var(--ink-error)", color: "#ffffff" }
      : variant === "outline"
      ? {
          background: "var(--ink-surface-lowest)",
          color: "var(--ink-on-surface)",
        }
      : { background: "transparent", color: "var(--ink-on-surface)" };

  const borderCls =
    variant === "ghost"
      ? "border border-transparent hover:bg-black/5 dark:hover:bg-white/5"
      : "ink-border ink-shadow-sm hover:-translate-y-0.5 active:translate-y-0";

  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${sizeCls} ${borderCls} ${className}`}
      style={{ ...variantStyle, ...style }}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
      {children}
    </button>
  );
}

export function InkBadge({
  children,
  tone = "primary",
  inked = false,
  className = "",
}: {
  children: React.ReactNode;
  tone?: "primary" | "secondary" | "neutral" | "success" | "warning" | "danger";
  inked?: boolean;
  className?: string;
}) {
  const toneStyle: Record<string, React.CSSProperties> = {
    primary: {
      background: "var(--ink-primary-fixed)",
      color: "var(--ink-on-primary-fixed)",
    },
    secondary: {
      background: "var(--ink-secondary-fixed)",
      color: "var(--ink-on-secondary-fixed)",
    },
    neutral: {
      background: "var(--ink-surface-high)",
      color: "var(--ink-on-surface-variant)",
    },
    success: {
      background: "#dcfce7",
      color: "#166534",
    },
    warning: {
      background: "#fef3c7",
      color: "#92400e",
    },
    danger: {
      background: "var(--ink-error-container)",
      color: "var(--ink-on-error-container)",
    },
  };

  return (
    <span
      className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-extrabold tracking-wide ${
        inked
          ? "ink-border ink-shadow-sm"
          : "border border-[var(--ink-border)]/35"
      } ${className}`}
      style={toneStyle[tone]}
    >
      {children}
    </span>
  );
}

export function InkAvatar({
  name,
  avatar,
  online,
  size = "md",
  isGroup = false,
}: {
  name: string;
  avatar?: string;
  online?: boolean;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  isGroup?: boolean;
}) {
  const dim =
    size === "xl"
      ? "h-20 w-20 text-2xl"
      : size === "lg"
      ? "h-12 w-12 text-lg"
      : size === "md"
      ? "h-10 w-10 text-sm"
      : size === "sm"
      ? "h-8 w-8 text-xs"
      : "h-6 w-6 text-[10px]";

  const initials = (name || "K")
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  const isUrl =
    avatar &&
    (avatar.startsWith("http://") ||
      avatar.startsWith("https://") ||
      avatar.startsWith("data:") ||
      avatar.startsWith("/"));

  return (
    <div className="relative inline-flex shrink-0">
      <div
        className={`${dim} rounded-full ink-border flex items-center justify-center font-display font-extrabold overflow-hidden select-none text-white`}
        style={{
          background: isGroup ? "var(--grad-secondary)" : "var(--grad-primary)",
        }}
      >
        {isUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatar}
            alt={name}
            className="h-full w-full object-cover"
          />
        ) : avatar && avatar.length <= 4 ? (
          <span>{avatar}</span>
        ) : (
          <span>{initials || "K"}</span>
        )}
      </div>
      {online ? (
        <span
          className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[var(--ink-surface-lowest)]"
          style={{ background: "#ec4899" }}
          title="Online"
        />
      ) : null}
    </div>
  );
}

export function InkToggle({
  checked,
  onChange,
  disabled = false,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className="relative inline-flex h-7 w-12 shrink-0 items-center rounded-full ink-border transition-colors cursor-pointer disabled:opacity-50"
      style={{
        background: checked
          ? "var(--grad-primary)"
          : "var(--ink-surface-highest)",
      }}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white border border-[var(--ink-border)] transition-transform ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

export function OtpDigits({
  value,
  onChange,
  disabled = false,
  autoFocus = true,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || "");

  const handleDigitChange = (idx: number, raw: string) => {
    const clean = raw.replace(/\D/g, "");
    if (!clean) {
      const next = [...digits];
      next[idx] = "";
      onChange(next);
      return;
    }

    if (clean.length > 1) {
      const pasted = clean.slice(0, 6).split("");
      const next = Array.from({ length: 6 }, (_, i) => pasted[i] || "");
      onChange(next);
      const focusIdx = Math.min(clean.length, 5);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[idx] = clean;
    onChange(next);
    if (idx < 5) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  const handleKeyDown = (
    idx: number,
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (e.key === "Backspace" && !digits[idx] && idx > 0) {
      const next = [...digits];
      next[idx - 1] = "";
      onChange(next);
      inputRefs.current[idx - 1]?.focus();
    } else if (e.key === "ArrowLeft" && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    } else if (e.key === "ArrowRight" && idx < 5) {
      inputRefs.current[idx + 1]?.focus();
    }
  };

  return (
    <div className="flex items-center justify-center gap-2 sm:gap-3">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputRefs.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={idx === 0 ? "one-time-code" : "off"}
          maxLength={6}
          disabled={disabled}
          autoFocus={autoFocus && idx === 0}
          value={digit}
          onChange={(e) => handleDigitChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          className="h-12 w-10 sm:h-14 sm:w-12 rounded-xl ink-border text-center font-display text-xl font-extrabold outline-none focus:ring-2 focus:ring-[var(--ink-primary)]"
          style={{
            background: "var(--ink-surface-lowest)",
            color: "var(--ink-on-surface)",
          }}
        />
      ))}
    </div>
  );
}

export function InkModal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = "max-w-lg",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90dvh] flex flex-col rounded-3xl ink-border ink-shadow-md overflow-hidden`}
        style={{
          background: "var(--ink-surface-lowest)",
          color: "var(--ink-on-surface)",
        }}
      >
        <div
          className="flex items-start justify-between gap-3 px-5 py-4 border-b-2 border-[var(--ink-border)]"
          style={{ background: "var(--ink-surface-low)" }}
        >
          <div>
            <h2 className="font-display text-lg font-extrabold leading-tight">
              {title}
            </h2>
            {subtitle ? (
              <p className="text-xs mt-0.5 opacity-75">{subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="h-8 w-8 rounded-full ink-border flex items-center justify-center hover:opacity-80 cursor-pointer shrink-0"
            style={{ background: "var(--ink-surface-lowest)" }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}

export function NetworkBanner({
  isOnline,
  wsConnected,
  isSyncingOutbox,
  pendingCount,
  onSyncNow,
}: {
  isOnline: boolean;
  wsConnected: boolean;
  isSyncingOutbox: boolean;
  pendingCount: number;
  onSyncNow?: () => void;
}) {
  if (isOnline && wsConnected && !isSyncingOutbox && pendingCount === 0) {
    return null;
  }

  let text = "Reconnecting realtime socket...";
  let bg = "#fef3c7";
  let fg = "#92400e";

  if (!isOnline) {
    text =
      pendingCount > 0
        ? `Offline mode — ${pendingCount} queued item${
            pendingCount > 1 ? "s" : ""
          } waiting to send`
        : "Offline mode — cached messages remain readable";
    bg = "var(--ink-error-container)";
    fg = "var(--ink-on-error-container)";
  } else if (isSyncingOutbox) {
    text = `Syncing ${pendingCount || ""} queued item${
      pendingCount === 1 ? "" : "s"
    }...`;
    bg = "var(--ink-primary-fixed)";
    fg = "var(--ink-on-primary-fixed)";
  } else if (pendingCount > 0) {
    text = `${pendingCount} pending offline item${
      pendingCount > 1 ? "s" : ""
    } ready to sync`;
    bg = "var(--ink-secondary-fixed)";
    fg = "var(--ink-on-secondary-fixed)";
  }

  return (
    <div
      className="px-4 py-1.5 text-xs font-bold flex items-center justify-center gap-2 border-b-2 border-[var(--ink-border)]"
      style={{ background: bg, color: fg }}
    >
      {!isOnline ? (
        <WifiOff className="h-3.5 w-3.5 shrink-0" />
      ) : isSyncingOutbox ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
      ) : (
        <RefreshCw className="h-3.5 w-3.5 shrink-0" />
      )}
      <span>{text}</span>
      {isOnline && pendingCount > 0 && !isSyncingOutbox && onSyncNow ? (
        <button
          type="button"
          onClick={onSyncNow}
          className="underline ml-1 cursor-pointer"
        >
          Sync now
        </button>
      ) : null}
    </div>
  );
}
