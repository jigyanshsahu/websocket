import fs from "fs";
import http from "http";
import https from "https";
import path from "path";

const MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".cjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".wasm": "application/wasm",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".map": "application/json",
};

function isProxiedPath(pathname) {
    return (
        pathname === "/api" ||
        pathname.startsWith("/api/") ||
        pathname === "/health" ||
        pathname === "/ready" ||
        pathname === "/ws" ||
        pathname.startsWith("/ws/")
    );
}

function resolveStaticFilePath(staticRoot, pathname) {
    let decoded = pathname;
    try {
        decoded = decodeURIComponent(pathname);
    } catch {
        decoded = "/";
    }
    const cleanRel = decoded.replace(/^\/+/, "");

    const tryCandidate = (rel) => {
        const full = path.resolve(staticRoot, rel);
        if (!full.startsWith(staticRoot)) return null;
        try {
            const stat = fs.statSync(full);
            if (stat.isFile()) return full;
        } catch {
            // Not found
        }
        return null;
    };

    if (!cleanRel) {
        return tryCandidate("index.html");
    }

    return (
        tryCandidate(cleanRel) ||
        tryCandidate(`${cleanRel}.html`) ||
        tryCandidate(path.join(cleanRel, "index.html")) ||
        (!cleanRel.startsWith("_expo/") ? tryCandidate("index.html") : null)
    );
}

function forwardHttpRequest(req, res, targetBaseUrl) {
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
                    error: "KRYPT backend server is unreachable (offline mode active)",
                })
            );
        } else {
            res.destroy();
        }
    });

    req.pipe(proxyReq);
}

function forwardWsUpgrade(req, clientSocket, head, targetBaseUrl) {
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
        clientSocket.write(`HTTP/1.1 ${proxyRes.statusCode || 502} Bad Gateway\r\nConnection: close\r\n\r\n`);
        clientSocket.destroy();
    });

    proxyReq.on("error", () => {
        clientSocket.destroy();
    });

    proxyReq.end();
}

export async function createDesktopLoopbackServer({
    staticDir,
    backendUrl = "http://localhost:3000",
    port = 0,
}) {
    const staticRoot = path.resolve(staticDir);

    const server = http.createServer((req, res) => {
        const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
        if (reqUrl.pathname === "/healthz") {
            res.writeHead(200, { "Content-Type": "text/plain" });
            res.end("ok\n");
            return;
        }

        if (isProxiedPath(reqUrl.pathname)) {
            forwardHttpRequest(req, res, backendUrl);
            return;
        }

        const filePath = resolveStaticFilePath(staticRoot, reqUrl.pathname);
        if (!filePath) {
            res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
            res.end("Not Found");
            return;
        }

        const ext = path.extname(filePath).toLowerCase();
        const mime = MIME_TYPES[ext] || "application/octet-stream";
        const headers = {
            "Content-Type": mime,
            ...(reqUrl.pathname.startsWith("/_expo/")
                ? { "Cache-Control": "public, max-age=2592000, immutable" }
                : { "Cache-Control": "no-cache" }),
        };

        res.writeHead(200, headers);
        fs.createReadStream(filePath).pipe(res);
    });

    server.on("upgrade", (req, socket, head) => {
        const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
        if (reqUrl.pathname === "/ws" || reqUrl.pathname.startsWith("/ws/")) {
            forwardWsUpgrade(req, socket, head, backendUrl);
            return;
        }
        socket.destroy();
    });

    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", resolve);
    });

    const address = server.address();
    const boundPort = typeof address === "object" && address ? address.port : port;
    return {
        server,
        port: boundPort,
        url: `http://127.0.0.1:${boundPort}`,
        close: () =>
            new Promise((resolve) => {
                server.close(() => resolve());
            }),
    };
}
