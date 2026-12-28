/* eslint-disable no-restricted-globals */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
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
    icon: "/favicon.ico",
    badge: "/favicon.ico",
    data: payload.data || {},
  };

  event.waitUntil(self.registration.showNotification(payload.title || "KRYPT", options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const targetUrl =
    data.conversationId
      ? `/chat/${data.conversationId}`
      : data.type === "connection_request"
      ? "/(tabs)/discover"
      : "/(tabs)";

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
