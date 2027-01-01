import { apiService } from "./api";

export type BrowserNotificationPermission =
  | "granted"
  | "denied"
  | "default"
  | "unsupported";

export interface PushRegistrationResult {
  ok: boolean;
  provider?: "webpush";
  token?: string;
  reason?: string;
}

let activePushInfo: {
  provider: "webpush";
  token: string;
} | null = null;

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function getNotificationPermission(): BrowserNotificationPermission {
  if (typeof window === "undefined" || typeof Notification === "undefined") {
    return "unsupported";
  }
  return Notification.permission;
}

export async function getNotificationPermissionAsync(): Promise<BrowserNotificationPermission> {
  return getNotificationPermission();
}

export function isDocumentHidden(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  return document.visibilityState !== "visible";
}

export function hasActiveBackgroundPush(): boolean {
  return activePushInfo !== null;
}

export async function requestNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (typeof Notification === "undefined") {
    return "unsupported";
  }
  if (Notification.permission === "granted") {
    return "granted";
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function registerBackgroundPushAsync(options?: {
  promptIfNeeded?: boolean;
}): Promise<PushRegistrationResult> {
  const permission = options?.promptIfNeeded
    ? await requestNotificationPermission()
    : await getNotificationPermissionAsync();

  if (permission !== "granted") {
    return { ok: false, reason: `Permission ${permission}` };
  }

  if (
    typeof window === "undefined" ||
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window)
  ) {
    return { ok: false, reason: "Web Push API unavailable in this browser" };
  }

  try {
    const vapid = await apiService.getVapidPublicKey();
    if (!vapid.enabled || !vapid.publicKey) {
      return { ok: false, reason: "Server Web Push VAPID keys not configured" };
    }

    const registration = await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
    });
    await navigator.serviceWorker.ready;

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      const applicationServerKey = urlBase64ToUint8Array(vapid.publicKey);
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
      });
    }

    const subJson = subscription.toJSON();
    await apiService.registerPushSubscription({
      platform: "web",
      provider: "webpush",
      token: subscription.endpoint,
      subscription: subJson,
      deviceLabel:
        typeof navigator.userAgent === "string"
          ? navigator.userAgent.slice(0, 120)
          : "Web Browser",
    });

    activePushInfo = { provider: "webpush", token: subscription.endpoint };
    return {
      ok: true,
      provider: "webpush",
      token: subscription.endpoint,
    };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "Web Push registration failed",
    };
  }
}

export async function unregisterBackgroundPushAsync(): Promise<void> {
  const previous = activePushInfo;
  activePushInfo = null;

  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await apiService
          .unregisterPushSubscription(endpoint, "webpush")
          .catch(() => {});
        await sub.unsubscribe().catch(() => {});
        return;
      }
    } catch {
      // Ignore
    }
  }

  if (previous) {
    await apiService
      .unregisterPushSubscription(previous.token, previous.provider)
      .catch(() => {});
  }
}

export interface NotificationTargetData {
  type?: string;
  conversationId?: string;
  requestId?: string;
}

export function subscribeNotificationNavigation(
  onNavigate: (data: NotificationTargetData) => void
): () => void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return () => {};
  }
  const handler = (event: MessageEvent) => {
    if (event.data?.type === "krypt:notification-click") {
      onNavigate((event.data.data || {}) as NotificationTargetData);
    }
  };
  navigator.serviceWorker.addEventListener("message", handler);
  return () => {
    navigator.serviceWorker.removeEventListener("message", handler);
  };
}

export function showBrowserNotification(opts: {
  title: string;
  body: string;
  tag?: string;
  requireInteraction?: boolean;
  onClick?: () => void;
}) {
  if (
    typeof Notification === "undefined" ||
    Notification.permission !== "granted"
  ) {
    return null;
  }

  try {
    const notification = new Notification(opts.title, {
      body: opts.body,
      tag: opts.tag,
      requireInteraction: opts.requireInteraction,
    });
    notification.onclick = () => {
      if (typeof window !== "undefined") {
        window.focus();
      }
      notification.close();
      opts.onClick?.();
    };
    return notification;
  } catch {
    return null;
  }
}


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
