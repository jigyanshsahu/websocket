import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import {
  applyWebSecurityHeaders,
  buildContentSecurityPolicy,
  forwardHttpRequest,
  isProxiedPath,
} from "../server.mjs";
import {
  hasPlausibleSessionCookies,
  hasUnexpiredJwtShape,
  isProtectedAppRoute,
  resolvePostAuthDestination,
  sanitizeInternalRedirect,
} from "../src/services/authRedirect.ts";

test("isProxiedPath routes API, health, ready, and WS paths to backend", () => {
  assert.equal(isProxiedPath("/api"), true);
  assert.equal(isProxiedPath("/api/auth/me"), true);
  assert.equal(isProxiedPath("/api/conversations/123/messages"), true);
  assert.equal(isProxiedPath("/health"), true);
  assert.equal(isProxiedPath("/ready"), true);
  assert.equal(isProxiedPath("/ws"), true);
  assert.equal(isProxiedPath("/ws/stream"), true);

  assert.equal(isProxiedPath("/"), false);
  assert.equal(isProxiedPath("/chats"), false);
  assert.equal(isProxiedPath("/discover"), false);
  assert.equal(isProxiedPath("/healthz"), false);
  assert.equal(isProxiedPath("/_next/static/chunk.js"), false);
});

test("forwardHttpRequest proxies HTTP calls & preserves headers/status", async () => {
  const upstream = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        method: req.method,
        url: req.url,
        auth: req.headers.authorization || null,
      })
    );
  });

  await new Promise((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  const { port } = upstream.address();

  const proxyServer = http.createServer((req, res) => {
    forwardHttpRequest(req, res, `http://127.0.0.1:${port}`);
  });
  await new Promise((resolve) => proxyServer.listen(0, "127.0.0.1", resolve));
  const proxyPort = proxyServer.address().port;

  try {
    const res = await fetch(
      `http://127.0.0.1:${proxyPort}/api/auth/me?foo=bar`,
      {
        headers: { Authorization: "Bearer test-jwt" },
      }
    );
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.method, "GET");
    assert.equal(data.url, "/api/auth/me?foo=bar");
    assert.equal(data.auth, "Bearer test-jwt");
  } finally {
    proxyServer.close();
    upstream.close();
  }
});

test("forwardHttpRequest returns 502 JSON gracefully when backend is unreachable", async () => {
  const proxyServer = http.createServer((req, res) => {
    forwardHttpRequest(req, res, "http://127.0.0.1:59999");
  });
  await new Promise((resolve) => proxyServer.listen(0, "127.0.0.1", resolve));
  const proxyPort = proxyServer.address().port;

  try {
    const res = await fetch(`http://127.0.0.1:${proxyPort}/api/conversations`);
    assert.equal(res.status, 502);
    const data = await res.json();
    assert.match(data.error, /offline mode active/i);
  } finally {
    proxyServer.close();
  }
});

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

test("sanitizeInternalRedirect & resolvePostAuthDestination prevent open redirects", () => {
  assert.equal(sanitizeInternalRedirect("/chats/abc-123?foo=1"), "/chats/abc-123?foo=1");
  assert.equal(sanitizeInternalRedirect("https://evil.example/phish"), null);
  assert.equal(sanitizeInternalRedirect("//evil.example"), null);
  assert.equal(sanitizeInternalRedirect("/login"), null);
  assert.equal(sanitizeInternalRedirect("/register?step=1"), null);

  assert.equal(
    resolvePostAuthDestination({
      pendingConnectUsername: "maya_c",
      postAuthRedirect: "/settings",
    }),
    "/discover"
  );
  assert.equal(
    resolvePostAuthDestination({
      pendingConnectUsername: null,
      postAuthRedirect: "/chats/room-1",
    }),
    "/chats/room-1"
  );
  assert.equal(
    resolvePostAuthDestination({
      pendingConnectUsername: null,
      postAuthRedirect: "//evil.com",
    }),
    "/chats"
  );
});

test("isProtectedAppRoute & hasPlausibleSessionCookies enforce server route protection", () => {
  assert.equal(isProtectedAppRoute("/chats"), true);
  assert.equal(isProtectedAppRoute("/chats/abc-123"), true);
  assert.equal(isProtectedAppRoute("/discover"), true);
  assert.equal(isProtectedAppRoute("/profile"), true);
  assert.equal(isProtectedAppRoute("/settings"), true);

  assert.equal(isProtectedAppRoute("/"), false);
  assert.equal(isProtectedAppRoute("/login"), false);
  assert.equal(isProtectedAppRoute("/register"), false);

  const b64 = (obj) =>
    Buffer.from(JSON.stringify(obj))
      .toString("base64")
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
  const futureToken = `${b64({ alg: "HS256" })}.${b64({ sub: "user-1", exp: Date.now() + 60_000 })}.sig`;
  const expiredToken = `${b64({ alg: "HS256" })}.${b64({ sub: "user-1", exp: Date.now() - 10_000 })}.sig`;

  assert.equal(hasUnexpiredJwtShape(futureToken), true);
  assert.equal(hasUnexpiredJwtShape(expiredToken), false);
  assert.equal(hasUnexpiredJwtShape("not-a-jwt"), false);
  assert.equal(hasPlausibleSessionCookies(undefined, undefined), false);
  assert.equal(hasPlausibleSessionCookies(expiredToken, ""), false);
  assert.equal(hasPlausibleSessionCookies(futureToken, undefined), true);
});
