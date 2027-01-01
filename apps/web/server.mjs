import http from "http";
import https from "https";
import next from "next";

const IS_DEV = process.argv.includes("--dev") || process.env.NODE_ENV === "development";
const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || (IS_DEV ? 3001 : 8081));
const BACKEND_URL = (process.env.BACKEND_URL || "http://localhost:3000").replace(/\/$/, "");

export function isProxiedPath(pathname) {
  return (
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname === "/health" ||
    pathname === "/ready" ||
    pathname === "/ws" ||
    pathname.startsWith("/ws/")
  );
}

export function forwardHttpRequest(req, res, targetBaseUrl) {
  const upstream = new URL(req.url || "/", targetBaseUrl);
  const transport = upstream.protocol === "https:" ? https : http;
  const headers = { ...req.headers };
  headers.host = upstream.host;

  const proxyReq = transport.request(
    {
      protocol: upstream.protocol,
      hostname: upstream.hostname,
      port: upstream.port || (upstream.protocol === "https:" ? 443 : 80),
      method: req.method,
      path: upstream.pathname + upstream.search,
      headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on("error", () => {
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: "KRYPT backend server is unavailable (offline mode active)",
        })
      );
    } else {
      res.destroy();
    }
  });

  req.pipe(proxyReq);
}

export function forwardWsUpgrade(req, clientSocket, head, targetBaseUrl) {
  const upstream = new URL(req.url || "/ws", targetBaseUrl);
  const transport = upstream.protocol === "https:" ? https : http;
  const headers = { ...req.headers };
  headers.host = upstream.host;

  const proxyReq = transport.request({
    protocol: upstream.protocol,
    hostname: upstream.hostname,
    port: upstream.port || (upstream.protocol === "https:" ? 443 : 80),
    method: "GET",
    path: upstream.pathname + upstream.search,
    headers,
  });

  proxyReq.on("upgrade", (proxyRes, proxySocket, proxyHead) => {
    let rawHeaders = `HTTP/1.1 101 ${proxyRes.statusMessage || "Switching Protocols"}\r\n`;
    for (const [k, v] of Object.entries(proxyRes.headers)) {
      if (Array.isArray(v)) {
        for (const item of v) rawHeaders += `${k}: ${item}\r\n`;
      } else if (v !== undefined) {
        rawHeaders += `${k}: ${v}\r\n`;
      }
    }
    rawHeaders += "\r\n";
    clientSocket.write(rawHeaders);
    if (proxyHead && proxyHead.length > 0) clientSocket.write(proxyHead);
    if (head && head.length > 0) proxySocket.write(head);

    proxySocket.pipe(clientSocket);
    clientSocket.pipe(proxySocket);

    proxySocket.on("error", () => clientSocket.destroy());
    clientSocket.on("error", () => proxySocket.destroy());
  });

  proxyReq.on("response", (proxyRes) => {
    clientSocket.write(
      `HTTP/1.1 ${proxyRes.statusCode || 502} Bad Gateway\r\nConnection: close\r\n\r\n`
    );
    clientSocket.destroy();
  });

  proxyReq.on("error", () => {
    clientSocket.destroy();
  });

  proxyReq.end();
}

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

async function main() {
  const app = next({ dev: IS_DEV, hostname: HOST, port: PORT });
  const handle = app.getRequestHandler();
  await app.prepare();

  const upgradeHandler = app.getUpgradeHandler ? app.getUpgradeHandler() : null;

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
    if (reqUrl.pathname === "/healthz") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end("ok\n");
      return;
    }

    if (isProxiedPath(reqUrl.pathname)) {
      forwardHttpRequest(req, res, BACKEND_URL);
      return;
    }

    applyWebSecurityHeaders(res);
    void handle(req, res);
  });

  server.on("upgrade", (req, socket, head) => {
    const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
    if (reqUrl.pathname === "/ws" || reqUrl.pathname.startsWith("/ws/")) {
      forwardWsUpgrade(req, socket, head, BACKEND_URL);
      return;
    }
    if (IS_DEV && upgradeHandler) {
      void upgradeHandler(req, socket, head);
      return;
    }
    socket.destroy();
  });

  server.listen(PORT, HOST, () => {
    console.log(
      JSON.stringify({
        service: "krypt-web",
        dev: IS_DEV,
        url: `http://${HOST}:${PORT}`,
        backendUrl: BACKEND_URL,
      })
    );
  });
}

if (process.argv[1] && new URL(import.meta.url).pathname.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop())) {
  void main();
}
