import { Platform } from "react-native";

export type BrowserNotificationPermission =
  | "granted"
  | "denied"
  | "default"
  | "unsupported";

export function getNotificationPermission(): BrowserNotificationPermission {
  if (Platform.OS !== "web" || typeof Notification === "undefined") {
    return "unsupported";
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (Platform.OS !== "web" || typeof Notification === "undefined") {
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

export function isDocumentHidden(): boolean {
  if (Platform.OS !== "web" || typeof document === "undefined") {
    return false;
  }
  return document.visibilityState !== "visible";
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
