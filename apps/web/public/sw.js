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
