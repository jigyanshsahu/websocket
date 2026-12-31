import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { forwardHttpRequest, isProxiedPath } from "../server.mjs";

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
