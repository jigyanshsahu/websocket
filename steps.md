# Pre-Deployment Implementation Guide (`steps.md`)

This guide contains **exact, copy-paste-ready instructions** for preparing **KRYPT (`apps/web` + `backend`)** for v1 production deployment on **Render** (Web & Mobile Browser + single Node.js backend + managed PostgreSQL).

> **Instructions for the executing agent/model:**
> - Execute Steps **1 through 12** strictly **in order**.
> - Do **not** modify any files outside the ones explicitly listed below.
> - Do **not** install any new npm packages (all changes use built-in Node/Web APIs).
> - Use exact target strings and code blocks verbatim. If a target string does not match due to whitespace, read only the surrounding 30 lines of that file and adapt minimally.
> - Note: The shell on Windows is **PowerShell 5.1** — do not use `&&` or `||` outside npm scripts; separate commands with `;` and check `$LASTEXITCODE`.
> - Run the verification commands in **Step 13** after all edits and report the exact pass/fail counts.

---

## Step 1 — Ignore Root `data/` Directory (Prevent Leaking Local `vapid.json`)

**File:** `.gitignore`

**Replace the entire file contents with:**

```gitignore
node_modules/
.expo/
.next/
next-env.d.ts
*.tsbuildinfo
dist/
build/
.env
.env.*
!.env.example
data/
backend/data/
```

---

## Step 2 — Redact `resendApiKey` in Logger

**File:** `backend/src/logger.js`

**Find:**
```js
const SENSITIVE_KEYS = new Set([
    "token",
    "registrationtoken",
    "authorization",
    "cookie",
    "secret",
    "authsecret",
    "password",
    "smtppass",
    "code",
    "democode",
    "otp",
    "credential",
    "codehash",
]);
```

**Replace with:**
```js
const SENSITIVE_KEYS = new Set([
    "token",
    "registrationtoken",
    "authorization",
    "cookie",
    "secret",
    "authsecret",
    "password",
    "smtppass",
    "resendapikey",
    "code",
    "democode",
    "otp",
    "credential",
    "codehash",
]);
```

---

## Step 3 — Add Resend Env Config & Production Fail-Fast Checks

Render Free tier blocks outbound SMTP ports `465` and `587` (port `25` is blocked on all plans), so production supports `OTP_PROVIDER=resend` (HTTPS port `443`). Production must also fail fast if managed S3/R2 or VAPID keys are missing.

**File:** `backend/src/config.js`

### Edit 3A — Add `resend`, `S3_*`, and `VAPID_*` fail-fast validation

**Find:**
```js
        if (
            (otpProvider === "smtp" || otpProvider === "email") &&
            (!env.SMTP_USER || !env.SMTP_PASS)
        ) {
            throw new Error(
                "SMTP_USER and SMTP_PASS are required when OTP_PROVIDER=smtp in production"
            );
        }
    }
```

**Replace with:**
```js
        if (
            (otpProvider === "smtp" || otpProvider === "email") &&
            (!env.SMTP_USER || !env.SMTP_PASS)
        ) {
            throw new Error(
                "SMTP_USER and SMTP_PASS are required when OTP_PROVIDER=smtp in production"
            );
        }
        if (
            otpProvider === "resend" &&
            (!env.RESEND_API_KEY || !env.EMAIL_FROM)
        ) {
            throw new Error(
                "RESEND_API_KEY and EMAIL_FROM are required when OTP_PROVIDER=resend in production"
            );
        }
        if (
            !env.S3_ENDPOINT ||
            !env.S3_BUCKET ||
            !env.S3_ACCESS_KEY ||
            !env.S3_SECRET_KEY
        ) {
            throw new Error(
                "S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY, and S3_SECRET_KEY are required in production"
            );
        }
        if (
            parseBoolean(env.PUSH_ENABLED, true) &&
            (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY)
        ) {
            throw new Error(
                "VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are required in production when PUSH_ENABLED is true"
            );
        }
    }
```

### Edit 3B — Expose `resendApiKey` and `emailFrom` on returned config object

**Find:**
```js
        smtpUser: env.SMTP_USER || "",
        smtpPass: env.SMTP_PASS || "",
        smtpFrom: env.SMTP_FROM || "",
        seedDemoData: parseBoolean(env.SEED_DEMO_DATA, false),
```

**Replace with:**
```js
        smtpUser: env.SMTP_USER || "",
        smtpPass: env.SMTP_PASS || "",
        smtpFrom: env.SMTP_FROM || "",
        resendApiKey: String(env.RESEND_API_KEY || "").trim(),
        emailFrom: String(env.EMAIL_FROM || env.SMTP_FROM || "").trim(),
        seedDemoData: parseBoolean(env.SEED_DEMO_DATA, false),
```

---

## Step 4 — Add Resend HTTPS Email OTP Provider

### Edit 4A — Add `createResendOtpProvider` to `backend/src/services/email.js`

**File:** `backend/src/services/email.js`

**Append to the end of the file:**
```js

export function createResendOtpProvider({
    cfg = config,
    fetchImpl = fetch,
} = {}) {
    const apiKey = String(cfg.resendApiKey || "").trim();
    const from = String(cfg.emailFrom || cfg.smtpFrom || "").trim();
    return {
        name: "resend",
        isConfigured: Boolean(apiKey && from),
        async sendOtp(toEmail, code) {
            if (!apiKey || !from) {
                throw new Error(
                    "Resend credentials are missing. Configure RESEND_API_KEY and EMAIL_FROM."
                );
            }
            const expiresMinutes = Math.max(
                1,
                Math.floor((cfg.otpTtlMs || 300_000) / 60_000)
            );
            const content = buildOtpEmailContent({ code, expiresMinutes });

            const res = await fetchImpl("https://api.resend.com/emails", {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    from,
                    to: [toEmail],
                    subject: content.subject,
                    text: content.text,
                    html: content.html,
                }),
            });

            if (!res.ok) {
                const detail = await res.text().catch(() => "");
                throw new Error(
                    `Resend email failed (${res.status}): ${detail.slice(0, 200)}`
                );
            }

            logger.info("Email OTP sent via Resend", {
                email: maskEmail(toEmail),
            });
        },
    };
}
```

### Edit 4B — Wire `resend` into `backend/src/services/otp.js`

**File:** `backend/src/services/otp.js`

**Find:**
```js
import { createSmtpOtpProvider, resolveSmtpSettings } from "./email.js";
```

**Replace with:**
```js
import {
    createResendOtpProvider,
    createSmtpOtpProvider,
    resolveSmtpSettings,
} from "./email.js";
```

**Find:**
```js
export function resolveOtpProvider(cfg = config, channel = "phone") {
    const smtpSettings = resolveSmtpSettings(cfg);
    if (
        channel === "email" ||
        cfg.otpProvider === "smtp" ||
        cfg.otpProvider === "email"
    ) {
        if (smtpSettings.configured || cfg.isProduction) {
            return createSmtpOtpProvider({ cfg });
        }
        return createDevOtpProvider();
    }
    if (cfg.otpProvider === "twilio") {
        return createTwilioOtpProvider({
            accountSid: cfg.twilioAccountSid,
            authToken: cfg.twilioAuthToken,
            fromNumber: cfg.twilioFromNumber,
        });
    }
    return createDevOtpProvider();
}
```

**Replace with:**
```js
function hasRealEmailProvider(cfg = config) {
    return Boolean(
        (cfg.resendApiKey && (cfg.emailFrom || cfg.smtpFrom)) ||
            resolveSmtpSettings(cfg).configured
    );
}

export function resolveOtpProvider(cfg = config, channel = "phone") {
    const smtpSettings = resolveSmtpSettings(cfg);
    const hasResend = Boolean(
        cfg.resendApiKey && (cfg.emailFrom || cfg.smtpFrom)
    );

    if (cfg.otpProvider === "resend") {
        if (hasResend || cfg.isProduction) {
            return createResendOtpProvider({ cfg });
        }
        return createDevOtpProvider();
    }
    if (
        channel === "email" ||
        cfg.otpProvider === "smtp" ||
        cfg.otpProvider === "email"
    ) {
        if (hasResend && !smtpSettings.configured) {
            return createResendOtpProvider({ cfg });
        }
        if (smtpSettings.configured || cfg.isProduction) {
            return createSmtpOtpProvider({ cfg });
        }
        return createDevOtpProvider();
    }
    if (cfg.otpProvider === "twilio") {
        return createTwilioOtpProvider({
            accountSid: cfg.twilioAccountSid,
            authToken: cfg.twilioAuthToken,
            fromNumber: cfg.twilioFromNumber,
        });
    }
    return createDevOtpProvider();
}
```

**Find:**
```js
    {
        channel = String(target).includes("@") ? "email" : "phone",
        allowDevFallback = !resolveSmtpSettings(cfg).configured,
    } = {}
```

**Replace with:**
```js
    {
        channel = String(target).includes("@") ? "email" : "phone",
        allowDevFallback = !hasRealEmailProvider(cfg),
    } = {}
```

---

## Step 5 — Add Hourly Database Cleanup Job

Deletes expired `otp_challenges` (`> 1h`), revoked/expired `user_sessions` (`> 7d`), and consumed `one_time_pre_keys` (`> 30d`).

### Edit 5A — Create `backend/src/services/cleanup.js`

**Create new file:** `backend/src/services/cleanup.js`

```js
import { config } from "../config.js";
import { prisma } from "../db.js";
import { logger } from "../logger.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const DEFAULT_CLEANUP_INTERVAL_MS = HOUR_MS;
export const OTP_RETENTION_MS = HOUR_MS;
export const SESSION_RETENTION_MS = 7 * DAY_MS;
export const USED_OPK_RETENTION_MS = 30 * DAY_MS;

export async function runDatabaseCleanup({
    db = prisma,
    now = new Date(),
    sessionTtlMs = config.sessionTtlMs,
    otpRetentionMs = OTP_RETENTION_MS,
    sessionRetentionMs = SESSION_RETENTION_MS,
    usedOpkRetentionMs = USED_OPK_RETENTION_MS,
} = {}) {
    const nowMs = now.getTime();
    const otpCutoff = new Date(nowMs - otpRetentionMs);
    const revokedCutoff = new Date(nowMs - sessionRetentionMs);
    const inactiveSessionCutoff = new Date(nowMs - sessionTtlMs - sessionRetentionMs);
    const usedOpkCutoff = new Date(nowMs - usedOpkRetentionMs);

    const [otpRes, sessionRes, opkRes] = await Promise.all([
        db.otpChallenge.deleteMany({
            where: { expiresAt: { lt: otpCutoff } },
        }),
        db.userSession.deleteMany({
            where: {
                OR: [
                    { revokedAt: { lt: revokedCutoff } },
                    { lastSeenAt: { lt: inactiveSessionCutoff } },
                ],
            },
        }),
        db.oneTimePreKey.deleteMany({
            where: { usedAt: { lt: usedOpkCutoff } },
        }),
    ]);

    return {
        deletedOtps: otpRes?.count ?? 0,
        deletedSessions: sessionRes?.count ?? 0,
        deletedUsedOpks: opkRes?.count ?? 0,
    };
}

export function startCleanupScheduler({
    intervalMs = DEFAULT_CLEANUP_INTERVAL_MS,
    runCleanup = runDatabaseCleanup,
} = {}) {
    const execute = () => {
        runCleanup()
            .then((counts) => {
                if (
                    counts.deletedOtps > 0 ||
                    counts.deletedSessions > 0 ||
                    counts.deletedUsedOpks > 0
                ) {
                    logger.info("Database cleanup completed", counts);
                }
            })
            .catch((err) => {
                logger.warn("Database cleanup failed", { err });
            });
    };

    const timer = setInterval(execute, intervalMs);
    if (typeof timer.unref === "function") timer.unref();

    return () => {
        clearInterval(timer);
    };
}
```

### Edit 5B — Wire cleanup scheduler into `backend/server.js`

**File:** `backend/server.js`

**Find:**
```js
import { logger } from "./src/logger.js";
import { attachWebSocketServer } from "./src/ws/websocket.js";

let shuttingDown = false;
let exitScheduled = false;
```

**Replace with:**
```js
import { logger } from "./src/logger.js";
import { startCleanupScheduler } from "./src/services/cleanup.js";
import { attachWebSocketServer } from "./src/ws/websocket.js";

let shuttingDown = false;
let exitScheduled = false;
let stopCleanup = () => {};
```

**Find:**
```js
    closeWebSocketServer(() => {
        server.close(async () => {
```

**Replace with:**
```js
    stopCleanup();
    closeWebSocketServer(() => {
        server.close(async () => {
```

**Find:**
```js
async function start() {
    await initDb();
    server.listen(config.port, config.host, () => {
```

**Replace with:**
```js
async function start() {
    await initDb();
    stopCleanup = startCleanupScheduler();
    server.listen(config.port, config.host, () => {
```

---

## Step 6 — Update `.env.example`

**File:** `.env.example`

**Find:**
```env
# OTP Provider: "dev" | "smtp" (or "email") | "twilio"
OTP_PROVIDER=smtp
DEV_OTP_CODE=123456
```

**Replace with:**
```env
# OTP Provider: "dev" | "smtp" (or "email") | "resend" | "twilio"
# Note: Render Free blocks SMTP ports 465/587; use "resend" on Render Free.
OTP_PROVIDER=smtp
DEV_OTP_CODE=123456

# Resend HTTPS Email API (port 443 — recommended for Render Free)
# RESEND_API_KEY=re_xxxxxxxxxxxxx
# EMAIL_FROM="KRYPT Messenger <onboarding@resend.dev>"
```

**Append to the end of `.env.example`:**
```env

# Managed S3 / Cloudflare R2 (required in production)
# S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com
# S3_PUBLIC_ENDPOINT=https://<account>.r2.cloudflarestorage.com
# S3_BUCKET=krypt-media
# S3_REGION=auto
# S3_ACCESS_KEY=
# S3_SECRET_KEY=

# Hosted Coturn / TURN relay
# TURN_URL=turns:your-turn-host:5349
# TURN_SECRET=

# Web Push VAPID keys (required in production when PUSH_ENABLED=true)
# PUSH_ENABLED=true
# VAPID_PUBLIC_KEY=
# VAPID_PRIVATE_KEY=
# VAPID_SUBJECT=mailto:notifications@yourdomain.com
```

---

## Step 7 — Upgrade PWA Service Worker for True Offline Shell Caching

Caches static assets (`/_next/static/*`, logos, icons, manifest) and protected app routes (`/chats`, `/discover`, `/profile`, `/settings`) **network-first** so offline reloads open the app shell + IndexedDB history. **Never** caches `/api/*`, `/ws`, or signed media URLs. Supports cache purge via `{ type: "krypt:clear-shell-cache" }` on logout / `401`.

### Edit 7A — Replace `apps/web/public/sw.js`

**File:** `apps/web/public/sw.js`

**Replace the entire file contents with:**

```js
/* eslint-disable no-restricted-globals */

const SHELL_CACHE = "krypt-shell-v1";
const STATIC_PRECACHE_URLS = [
  "/",
  "/manifest.webmanifest",
  "/krypt-logo-light.png",
  "/krypt-logo-dark.png",
  "/icon-light.png",
  "/icon-dark.png",
];

function isCacheableStaticPath(pathname) {
  return (
    pathname.startsWith("/_next/static/") ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/krypt-logo-light.png" ||
    pathname === "/krypt-logo-dark.png" ||
    pathname === "/icon-light.png" ||
    pathname === "/icon-dark.png"
  );
}

function isCacheableAppPage(pathname) {
  return (
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/chats" ||
    pathname.startsWith("/chats/") ||
    pathname === "/discover" ||
    pathname === "/profile" ||
    pathname === "/settings"
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(STATIC_PRECACHE_URLS))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("krypt-shell-") && k !== SHELL_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "krypt:clear-shell-cache") {
    event.waitUntil(caches.delete(SHELL_CACHE));
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API, WebSocket, health probes, or local encrypted media tokens
  if (
    url.pathname === "/api" ||
    url.pathname.startsWith("/api/") ||
    url.pathname === "/ws" ||
    url.pathname.startsWith("/ws/") ||
    url.pathname === "/health" ||
    url.pathname === "/ready" ||
    url.pathname === "/healthz"
  ) {
    return;
  }

  if (isCacheableStaticPath(url.pathname)) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        try {
          const fresh = await fetch(req);
          if (fresh && fresh.ok) {
            void cache.put(req, fresh.clone());
          }
          return fresh;
        } catch {
          return cached || Response.error();
        }
      })
    );
    return;
  }

  if (req.mode === "navigate" && isCacheableAppPage(url.pathname)) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        try {
          const fresh = await fetch(req);
          if (fresh && fresh.ok && fresh.type === "basic") {
            void cache.put(url.pathname, fresh.clone());
          }
          return fresh;
        } catch {
          return (
            (await cache.match(url.pathname)) ||
            (await cache.match("/chats")) ||
            (await cache.match("/")) ||
            new Response("Offline — cached shell unavailable.", {
              status: 503,
              headers: { "Content-Type": "text/plain" },
            })
          );
        }
      })
    );
  }
});

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let payload = {
    title: "KRYPT",
    body: "You have a new message",
    tag: "krypt-general",
    data: {},
    category: "message",
  };

  try {
    const parsed = event.data.json();
    if (parsed && typeof parsed === "object") {
      payload = { ...payload, ...parsed };
    }
  } catch {
    const text = event.data.text();
    if (text) payload.body = text;
  }

  const options = {
    body: payload.body,
    tag: payload.tag || "krypt-general",
    renotify: true,
    requireInteraction: payload.category === "call",
    icon: "/icon-light.png",
    badge: "/icon-light.png",
    data: payload.data || {},
  };

  event.waitUntil(
    self.registration.showNotification(payload.title || "KRYPT", options)
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const targetUrl = data.conversationId
    ? `/chats/${data.conversationId}`
    : data.type === "connection_request"
    ? "/discover"
    : "/chats";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            client.postMessage({
              type: "krypt:notification-click",
              data,
              targetUrl,
            });
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
```

### Edit 7B — Export `registerAppServiceWorker` & `clearOfflineShellCache` from `apps/web/src/services/notifications.ts`

**File:** `apps/web/src/services/notifications.ts`

**Append to the end of the file:**
```ts

export async function registerAppServiceWorker(): Promise<void> {
  if (
    typeof window === "undefined" ||
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator)
  ) {
    return;
  }
  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    // Ignore SW registration failures on unsupported origins
  }
}

export async function clearOfflineShellCache(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration("/");
      reg?.active?.postMessage({ type: "krypt:clear-shell-cache" });
    }
    if ("caches" in window) {
      const keys = await window.caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith("krypt-shell-"))
          .map((k) => window.caches.delete(k))
      );
    }
  } catch {
    // Ignore cache cleanup errors
  }
}
```

### Edit 7C — Register SW on boot in `apps/web/src/components/ClientBootProvider.tsx`

**File:** `apps/web/src/components/ClientBootProvider.tsx`

**Find:**
```tsx
import { subscribeNotificationNavigation } from "../services/notifications";
```

**Replace with:**
```tsx
import {
  registerAppServiceWorker,
  subscribeNotificationNavigation,
} from "../services/notifications";
```

**Find:**
```tsx
  useEffect(() => {
    hydrateFromCookies();
    void hydrateAuthSession();
  }, [hydrateFromCookies, hydrateAuthSession]);
```

**Replace with:**
```tsx
  useEffect(() => {
    hydrateFromCookies();
    void hydrateAuthSession();
    void registerAppServiceWorker();
  }, [hydrateFromCookies, hydrateAuthSession]);
```

### Edit 7D — Purge SW shell cache on logout & unauthorized teardown in `apps/web/src/store/useAppStore.ts`

**File:** `apps/web/src/store/useAppStore.ts`

**Find:**
```ts
import {
  getNotificationPermission,
  getNotificationPermissionAsync,
  hasActiveBackgroundPush,
  isDocumentHidden,
  registerBackgroundPushAsync,
  requestNotificationPermission,
  showBrowserNotification,
  unregisterBackgroundPushAsync,
} from "../services/notifications";
```

**Replace with:**
```ts
import {
  clearOfflineShellCache,
  getNotificationPermission,
  getNotificationPermissionAsync,
  hasActiveBackgroundPush,
  isDocumentHidden,
  registerBackgroundPushAsync,
  requestNotificationPermission,
  showBrowserNotification,
  unregisterBackgroundPushAsync,
} from "../services/notifications";
```

**Inside `logout: async () => {`**, find:
```ts
    socketService.disconnect();
    cookies.remove(COOKIE_KEYS.authToken);
    offlineStorage.clearAll();
```

**Replace with:**
```ts
    socketService.disconnect();
    cookies.remove(COOKIE_KEYS.authToken);
    offlineStorage.clearAll();
    void clearOfflineShellCache();
```

**Inside `function clearUnauthorizedClientSession() {`**, find:
```ts
function clearUnauthorizedClientSession() {
  const current = useAppStore.getState();
  if (!current.isAuthenticated && !current.authToken) return;
  socketService.disconnect();
  cookies.remove(COOKIE_KEYS.authToken);
  offlineStorage.clearAll();
```

**Replace with:**
```ts
function clearUnauthorizedClientSession() {
  const current = useAppStore.getState();
  if (!current.isAuthenticated && !current.authToken) return;
  socketService.disconnect();
  cookies.remove(COOKIE_KEYS.authToken);
  offlineStorage.clearAll();
  void clearOfflineShellCache();
```

---

## Step 8 — Add `Secure` Flag to Client Cookies on HTTPS

**File:** `apps/web/src/services/cookies.ts`

**Find:**
```ts
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(
      value
    )}; Max-Age=${maxAgeSeconds}; Path=${path}; SameSite=${sameSite}`;
  },

  remove(name: string, path = "/"): void {
    if (!isDom()) return;
    document.cookie = `${encodeURIComponent(
      name
    )}=; Max-Age=0; Path=${path}; SameSite=Lax`;
  },
```

**Replace with:**
```ts
    const isSecure =
      typeof window !== "undefined" && window.location?.protocol === "https:";
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(
      value
    )}; Max-Age=${maxAgeSeconds}; Path=${path}; SameSite=${sameSite}${
      isSecure ? "; Secure" : ""
    }`;
  },

  remove(name: string, path = "/"): void {
    if (!isDom()) return;
    const isSecure =
      typeof window !== "undefined" && window.location?.protocol === "https:";
    document.cookie = `${encodeURIComponent(
      name
    )}=; Max-Age=0; Path=${path}; SameSite=Lax${isSecure ? "; Secure" : ""}`;
  },
```

---

## Step 9 — Add Pragmatic CSP & HSTS Headers in `apps/web/server.mjs`

**File:** `apps/web/server.mjs`

**Find:**
```js
export function applyWebSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(self), microphone=(self), display-capture=(self)"
  );
}
```

**Replace with:**
```js
function resolveExtraConnectOrigin(rawUrl) {
  if (!rawUrl) return "";
  try {
    return new URL(rawUrl).origin;
  } catch {
    return "";
  }
}

export function buildContentSecurityPolicy(env = process.env) {
  const s3Origin = resolveExtraConnectOrigin(env.S3_PUBLIC_ENDPOINT);
  const connectSources = ["'self'", "ws:", "wss:", "https:"];
  if (s3Origin && !connectSources.includes(s3Origin)) {
    connectSources.push(s3Origin);
  }
  const mediaSources = ["'self'", "blob:", "data:"];
  if (s3Origin) mediaSources.push(s3Origin);

  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    `media-src ${mediaSources.join(" ")}`,
    "font-src 'self' data:",
    `connect-src ${connectSources.join(" ")}`,
    "worker-src 'self' blob:",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

export function applyWebSecurityHeaders(res, env = process.env) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(self), microphone=(self), display-capture=(self)"
  );
  res.setHeader("Content-Security-Policy", buildContentSecurityPolicy(env));
  if (env.NODE_ENV === "production") {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains"
    );
  }
}
```

---

## Step 10 — Run `apps/web/Dockerfile` Runtime as Non-Root `USER node`

**File:** `apps/web/Dockerfile`

**Find:**
```dockerfile
COPY --from=builder /app/apps/web/.next ./apps/web/.next

WORKDIR /app/apps/web
EXPOSE 8081

CMD ["node", "server.mjs"]
```

**Replace with:**
```dockerfile
COPY --from=builder --chown=node:node /app/apps/web/.next ./apps/web/.next

WORKDIR /app/apps/web
USER node
EXPOSE 8081

CMD ["node", "server.mjs"]
```

*(Note: verify `.next` cache dir permissions are owned by `node:node` — `--chown=node:node` covers this.)*

---

## Step 11 — Add Render Blueprint (`render.yaml`)

Wires managed PostgreSQL (`krypt-db`), backend (`krypt-server`), and Next.js proxy client (`krypt-web`) so cookies stay first-party `SameSite=Lax`.

**Create new file:** `render.yaml`

```yaml
databases:
  - name: krypt-db
    databaseName: krypt
    user: krypt
    plan: free

services:
  - type: web
    name: krypt-server
    runtime: docker
    dockerfilePath: ./Dockerfile.server
    dockerContext: .
    plan: free
    healthCheckPath: /ready
    envVars:
      - key: NODE_ENV
        value: production
      - key: PORT
        value: "3000"
      - key: TRUST_PROXY
        value: "1"
      - key: SEED_DEMO_DATA
        value: "false"
      - key: DATABASE_URL
        fromDatabase:
          name: krypt-db
          property: connectionString
      - key: AUTH_SECRET
        generateValue: true
      - key: CORS_ORIGIN
        sync: false
      - key: OTP_PROVIDER
        value: resend
      - key: RESEND_API_KEY
        sync: false
      - key: EMAIL_FROM
        sync: false
      - key: S3_ENDPOINT
        sync: false
      - key: S3_PUBLIC_ENDPOINT
        sync: false
      - key: S3_BUCKET
        sync: false
      - key: S3_REGION
        value: auto
      - key: S3_ACCESS_KEY
        sync: false
      - key: S3_SECRET_KEY
        sync: false
      - key: TURN_URL
        sync: false
      - key: TURN_SECRET
        sync: false
      - key: PUSH_ENABLED
        value: "true"
      - key: VAPID_PUBLIC_KEY
        sync: false
      - key: VAPID_PRIVATE_KEY
        sync: false
      - key: VAPID_SUBJECT
        sync: false

  - type: web
    name: krypt-web
    runtime: docker
    dockerfilePath: ./apps/web/Dockerfile
    dockerContext: .
    plan: free
    healthCheckPath: /healthz
    envVars:
      - key: NODE_ENV
        value: production
      - key: PORT
        value: "8081"
      - key: BACKEND_URL
        sync: false
      - key: S3_PUBLIC_ENDPOINT
        sync: false
```

> **Post-deploy manual dashboard setup on Render:**
> 1. Set `krypt-web` `BACKEND_URL` to `https://<krypt-server>.onrender.com`.
> 2. Set `krypt-server` `CORS_ORIGIN` to `https://<krypt-web>.onrender.com`.
> 3. Supply `RESEND_API_KEY`, `EMAIL_FROM`, `S3_*` (e.g., Cloudflare R2), `TURN_URL`/`TURN_SECRET` (e.g., Metered or hosted Coturn), and `VAPID_*` (`mailto:` subject).

---

## Step 12 — Add Unit Tests

### Edit 12A — Resend provider and redaction tests

**File:** `backend/test/email.unit.test.js`

*(Note: `redactValue` is already imported on line 10 of `backend/test/email.unit.test.js`.)*

**Find:**
```js
import {
    buildOtpEmailContent,
    createSmtpOtpProvider,
    maskEmail as maskEmailService,
    resolveSmtpSettings,
} from "../src/services/email.js";
```

**Replace with:**
```js
import {
    buildOtpEmailContent,
    createResendOtpProvider,
    createSmtpOtpProvider,
    maskEmail as maskEmailService,
    resolveSmtpSettings,
} from "../src/services/email.js";
```

**Append to the end of `backend/test/email.unit.test.js`:**

```js
test("createResendOtpProvider sends OTP via Resend HTTPS API", async () => {
    let calledUrl = "";
    let calledInit = null;
    const provider = createResendOtpProvider({
        cfg: {
            resendApiKey: "re_test_123",
            emailFrom: "KRYPT <noreply@krypt.app>",
            otpTtlMs: 300_000,
        },
        fetchImpl: async (url, init) => {
            calledUrl = url;
            calledInit = init;
            return { ok: true, status: 200 };
        },
    });
    await provider.sendOtp("alice@example.com", "654321");
    assert.equal(calledUrl, "https://api.resend.com/emails");
    assert.equal(calledInit.method, "POST");
    assert.equal(calledInit.headers.Authorization, "Bearer re_test_123");
    assert.match(calledInit.body, /654321/);
    assert.match(calledInit.body, /alice@example\.com/);
});

test("logger redacts resendApiKey", () => {
    const redacted = redactValue({ resendApiKey: "re_secret_key" });
    assert.equal(redacted.resendApiKey, "[REDACTED]");
});
```

### Edit 12B — Update existing Twilio prod fixture, add Resend/S3/VAPID fail-fast & DB cleanup tests

**File:** `backend/test/hardening.unit.test.js`

**Find:**
```js
import { attachWebSocketServer } from "../src/ws/websocket.js";
```

**Replace with:**
```js
import { runDatabaseCleanup } from "../src/services/cleanup.js";
import { attachWebSocketServer } from "../src/ws/websocket.js";
```

**Find:**
```js
    const valid = loadConfig({
        NODE_ENV: "production",
        AUTH_SECRET: "a-very-long-production-secret-32chars!",
        CORS_ORIGIN: "https://krypt.app,https://app.krypt.app",
        OTP_PROVIDER: "twilio",
        TWILIO_ACCOUNT_SID: "AC123",
        TWILIO_AUTH_TOKEN: "tok",
        TWILIO_FROM_NUMBER: "+15550001111",
    });
```

**Replace with:**
```js
    const valid = loadConfig({
        NODE_ENV: "production",
        AUTH_SECRET: "a-very-long-production-secret-32chars!",
        CORS_ORIGIN: "https://krypt.app,https://app.krypt.app",
        OTP_PROVIDER: "twilio",
        TWILIO_ACCOUNT_SID: "AC123",
        TWILIO_AUTH_TOKEN: "tok",
        TWILIO_FROM_NUMBER: "+15550001111",
        S3_ENDPOINT: "https://r2.example.com",
        S3_BUCKET: "krypt-media",
        S3_ACCESS_KEY: "ak",
        S3_SECRET_KEY: "sk",
        PUSH_ENABLED: "true",
        VAPID_PUBLIC_KEY: "pub",
        VAPID_PRIVATE_KEY: "priv",
    });
```

**Append at the end of `backend/test/hardening.unit.test.js`:**
```js
test("loadConfig fails fast in production when Resend, S3, or VAPID env vars are missing", () => {
    const baseProd = {
        NODE_ENV: "production",
        AUTH_SECRET: "x".repeat(40),
        CORS_ORIGIN: "https://krypt.app",
        OTP_PROVIDER: "resend",
        RESEND_API_KEY: "re_123",
        EMAIL_FROM: "noreply@krypt.app",
        S3_ENDPOINT: "https://r2.example.com",
        S3_BUCKET: "krypt-media",
        S3_ACCESS_KEY: "ak",
        S3_SECRET_KEY: "sk",
        PUSH_ENABLED: "true",
        VAPID_PUBLIC_KEY: "pub",
        VAPID_PRIVATE_KEY: "priv",
    };

    assert.doesNotThrow(() => loadConfig(baseProd));
    assert.throws(() => loadConfig({ ...baseProd, RESEND_API_KEY: "" }), /RESEND_API_KEY/);
    assert.throws(() => loadConfig({ ...baseProd, S3_BUCKET: "" }), /S3_BUCKET/);
    assert.throws(() => loadConfig({ ...baseProd, VAPID_PRIVATE_KEY: "" }), /VAPID_PRIVATE_KEY/);
});

test("runDatabaseCleanup purges expired OTPs, revoked/stale sessions, and old used OPKs", async () => {
    const calls = {};
    const mockDb = {
        otpChallenge: {
            deleteMany: async (args) => {
                calls.otp = args;
                return { count: 2 };
            },
        },
        userSession: {
            deleteMany: async (args) => {
                calls.session = args;
                return { count: 3 };
            },
        },
        oneTimePreKey: {
            deleteMany: async (args) => {
                calls.opk = args;
                return { count: 4 };
            },
        },
    };
    const res = await runDatabaseCleanup({ db: mockDb, now: new Date("2026-12-31T12:00:00Z") });
    assert.deepEqual(res, { deletedOtps: 2, deletedSessions: 3, deletedUsedOpks: 4 });
    assert.ok(calls.otp.where.expiresAt.lt instanceof Date);
    assert.ok(Array.isArray(calls.session.where.OR));
    assert.ok(calls.opk.where.usedAt.lt instanceof Date);
});
```

### Edit 12C — CSP & HSTS header test

**File:** `apps/web/test/web.unit.test.mjs`

**Update the `server.mjs` import to include `buildContentSecurityPolicy`:**
```js
import {
  applyWebSecurityHeaders,
  buildContentSecurityPolicy,
  forwardHttpRequest,
  isProxiedPath,
} from "../server.mjs";
```

**Find the `applyWebSecurityHeaders` test and replace it with:**
```js
test("applyWebSecurityHeaders sets framing, MIME, referrer, CSP, and prod HSTS headers", () => {
  const headers = {};
  applyWebSecurityHeaders(
    {
      setHeader(k, v) {
        headers[k] = v;
      },
    },
    { NODE_ENV: "production", S3_PUBLIC_ENDPOINT: "https://media.krypt.app/bucket" }
  );
  assert.equal(headers["X-Content-Type-Options"], "nosniff");
  assert.equal(headers["X-Frame-Options"], "SAMEORIGIN");
  assert.equal(headers["Referrer-Policy"], "strict-origin-when-cross-origin");
  assert.match(headers["Permissions-Policy"], /camera=\(self\)/);
  assert.match(headers["Content-Security-Policy"], /default-src 'self'/);
  assert.match(headers["Content-Security-Policy"], /https:\/\/media\.krypt\.app/);
  assert.match(headers["Strict-Transport-Security"], /max-age=31536000/);

  const devCsp = buildContentSecurityPolicy({});
  assert.match(devCsp, /wss:/);
});
```

---

## Step 13 — Verify Everything (PowerShell 5.1)

Run this single verification command from the repository root:

```powershell
node --test backend/test/auth.unit.test.js backend/test/email.unit.test.js backend/test/e2ee_media_rich.unit.test.js backend/test/groups.unit.test.js backend/test/hardening.unit.test.js backend/test/links.unit.test.js backend/test/prekeys.unit.test.js backend/test/push.unit.test.js; $b=$LASTEXITCODE; npm run web:test; $w=$LASTEXITCODE; npm run typecheck; $t=$LASTEXITCODE; npm run web:build; $wb=$LASTEXITCODE; Write-Host "CODES b=$b w=$w t=$t wb=$wb"; if ($b -ne 0 -or $w -ne 0 -or $t -ne 0 -or $wb -ne 0) { exit 1 }
```

### Pass Criteria
- `CODES b=0 w=0 t=0 wb=0`
- Backend unit tests: **40/40 pass (`0` failed)** (36 existing + 4 new tests)
- Web unit tests: **6/6 pass**
- `typecheck`: **0 errors** across `@my-chat-app/web` and `@my-chat-app/mobile`
- `web:build`: **0 errors**, prints `ƒ Proxy (Middleware)` and all 9 App Router routes
- Optional quick check: `git status --short` confirms `data/` is ignored and no stray secrets are staged.
