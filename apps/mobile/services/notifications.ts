import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { apiService } from "./api";

export type BrowserNotificationPermission =
  | "granted"
  | "denied"
  | "default"
  | "unsupported";

export interface PushRegistrationResult {
  ok: boolean;
  provider?: "webpush" | "expo" | "fcm" | "apns";
  token?: string;
  reason?: string;
}

let activePushInfo: {
  provider: "webpush" | "expo" | "fcm" | "apns";
  token: string;
} | null = null;

if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: false,
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: false,
      shouldShowList: false,
    }),
  });
}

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
  if (Platform.OS !== "web") {
    return "default";
  }
  if (typeof Notification === "undefined") {
    return "unsupported";
  }
  return Notification.permission;
}

export async function getNotificationPermissionAsync(): Promise<BrowserNotificationPermission> {
  if (Platform.OS === "web") {
    return getNotificationPermission();
  }
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (perm.status === "granted") return "granted";
    if (perm.status === "denied") return "denied";
    return "default";
  } catch {
    return "unsupported";
  }
}

export async function requestNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (Platform.OS === "web") {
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

  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.status === "granted") return "granted";
    const next = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
      },
    });
    if (next.status === "granted") return "granted";
    return next.status === "denied" ? "denied" : "default";
  } catch {
    return "unsupported";
  }
}

export function isDocumentHidden(): boolean {
  if (Platform.OS !== "web" || typeof document === "undefined") {
    return false;
  }
  return document.visibilityState !== "visible";
}

export function hasActiveBackgroundPush(): boolean {
  return activePushInfo !== null;
}

export async function registerBackgroundPushAsync(): Promise<PushRegistrationResult> {
  const permission = await requestNotificationPermission();
  if (permission !== "granted") {
    return {
      ok: false,
      reason:
        permission === "denied"
          ? "Notification permission denied"
          : "Notification permission not granted",
    };
  }

  // Web Push via Service Worker + VAPID
  if (Platform.OS === "web") {
    if (
      typeof window === "undefined" ||
      typeof navigator === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window)
    ) {
      return { ok: false, reason: "Service Worker Push unavailable" };
    }

    try {
      const vapid = await apiService.getVapidPublicKey();
      if (!vapid.enabled || !vapid.publicKey) {
        return { ok: false, reason: "Server Web Push VAPID key unavailable" };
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
        reason:
          err instanceof Error ? err.message : "Web Push registration failed",
      };
    }
  }

  // Native iOS / Android: Expo Push (routes to APNs & FCM) + raw device token fallback
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("messages", {
        name: "Messages",
        importance: Notifications.AndroidImportance.HIGH,
        sound: "default",
      });
      await Notifications.setNotificationChannelAsync("calls", {
        name: "Incoming Calls",
        importance: Notifications.AndroidImportance.MAX,
        sound: "default",
        vibrationPattern: [0, 300, 200, 300],
      });
    }

    if (!Device.isDevice) {
      return {
        ok: false,
        reason: "Physical device required for native APNs/FCM push tokens",
      };
    }

    const platform = Platform.OS === "ios" ? "ios" : "android";
    const deviceLabel =
      [Device.brand, Device.modelName].filter(Boolean).join(" ") ||
      `${platform} device`;

    const projectId =
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)
        ?.eas?.projectId ??
      (Constants.easConfig as { projectId?: string } | null | undefined)
        ?.projectId;

    let provider: "expo" | "fcm" | "apns" = "expo";
    let token = "";

    try {
      const expoToken = await Notifications.getExpoPushTokenAsync(
        projectId ? { projectId } : undefined
      );
      token = expoToken.data;
      provider = "expo";
    } catch {
      const deviceToken = await Notifications.getDevicePushTokenAsync();
      token =
        typeof deviceToken.data === "string"
          ? deviceToken.data
          : String(deviceToken.data || "");
      provider = platform === "ios" ? "apns" : "fcm";
    }

    if (!token) {
      return { ok: false, reason: "Could not obtain native push token" };
    }

    await apiService.registerPushSubscription({
      platform,
      provider,
      token,
      deviceLabel,
    });

    activePushInfo = { provider, token };
    return { ok: true, provider, token };
  } catch (err) {
    return {
      ok: false,
      reason:
        err instanceof Error ? err.message : "Native push registration failed",
    };
  }
}

export async function unregisterBackgroundPushAsync(): Promise<void> {
  const previous = activePushInfo;
  activePushInfo = null;

  if (Platform.OS === "web" && typeof navigator !== "undefined" && "serviceWorker" in navigator) {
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
      // Fall back to cached activePushInfo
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
  if (Platform.OS === "web") {
    if (
      typeof navigator === "undefined" ||
      !("serviceWorker" in navigator)
    ) {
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

  void Notifications.getLastNotificationResponseAsync()
    .then((response) => {
      const data = response?.notification?.request?.content?.data;
      if (data && typeof data === "object") {
        onNavigate(data as NotificationTargetData);
      }
    })
    .catch(() => {});

  const sub = Notifications.addNotificationResponseReceivedListener(
    (response) => {
      const data = response?.notification?.request?.content?.data;
      if (data && typeof data === "object") {
        onNavigate(data as NotificationTargetData);
      }
    }
  );
  return () => {
    sub.remove();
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
    Platform.OS !== "web" ||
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
