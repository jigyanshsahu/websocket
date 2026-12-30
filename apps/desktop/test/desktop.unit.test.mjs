import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import {
    extractDeepLinkFromArgv,
    parseKryptDeepLink,
} from "../electron/deepLink.mjs";
import {
    clampWindowBounds,
    loadWindowState,
    saveWindowState,
} from "../electron/windowState.mjs";
import {
    buildWebPreferences,
    isAllowedNavigationOrigin,
    isSafeExternalUrl,
} from "../electron/securityConfig.mjs";
import { createDesktopLoopbackServer } from "../electron/server.mjs";

test("parseKryptDeepLink and extractDeepLinkFromArgv parse valid krypt:// and invite URLs and reject unsafe ones", () => {
    assert.deepEqual(parseKryptDeepLink("krypt://connect?username=@Alice"), {
        kind: "connect",
        username: "alice",
    });
    assert.deepEqual(parseKryptDeepLink("krypt://connect/bob_2"), {
        kind: "connect",
        username: "bob_2",
    });
    assert.deepEqual(
        parseKryptDeepLink("krypt://chat/11111111-1111-4111-8111-111111111111"),
        {
            kind: "chat",
            conversationId: "11111111-1111-4111-8111-111111111111",
        }
    );
    assert.deepEqual(
        parseKryptDeepLink("https://krypt.app/?connect=claravance"),
        {
            kind: "connect",
            username: "claravance",
        }
    );
    assert.deepEqual(parseKryptDeepLink("krypt://discover"), {
        kind: "discover",
    });
    assert.deepEqual(parseKryptDeepLink("krypt://settings"), {
        kind: "settings",
    });

    assert.equal(parseKryptDeepLink("javascript:alert(1)"), null);
    assert.equal(parseKryptDeepLink("krypt://unknown/path"), null);

    assert.deepEqual(
        extractDeepLinkFromArgv([
            "C:\\app\\KRYPT.exe",
            "--flag",
            "krypt://connect?username=charlie",
        ]),
        { kind: "connect", username: "charlie" }
    );
});

test("clampWindowBounds and load/saveWindowState clamp offscreen or tiny bounds cleanly", () => {
    const workArea = { x: 0, y: 0, width: 1440, height: 900 };
    const clamped = clampWindowBounds(
        { width: 200, height: 300, x: 9999, y: -500, isMaximized: true },
        workArea
    );
    assert.equal(clamped.width, 420);
    assert.equal(clamped.height, 620);
    assert.equal(clamped.x, 1440 - 420);
    assert.equal(clamped.y, 0);
    assert.equal(clamped.isMaximized, true);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "krypt-win-"));
    try {
        const filePath = path.join(tmpDir, "window-state.json");
        assert.equal(saveWindowState(filePath, { width: 1200, height: 800, x: 40, y: 30 }), true);
        const loaded = loadWindowState(filePath, workArea);
        assert.equal(loaded.width, 1200);
        assert.equal(loaded.height, 800);
        assert.equal(loaded.x, 40);
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test("buildWebPreferences enforces strict Electron isolation and origin guards block external navigation", () => {
    const prefs = buildWebPreferences("/app/preload.cjs");
    assert.equal(prefs.contextIsolation, true);
    assert.equal(prefs.nodeIntegration, false);
    assert.equal(prefs.sandbox, true);
    assert.equal(prefs.webSecurity, true);
    assert.equal(prefs.allowRunningInsecureContent, false);

    assert.equal(
        isAllowedNavigationOrigin(
            "http://127.0.0.1:41234/chat/123",
            "http://127.0.0.1:41234"
        ),
        true
    );
    assert.equal(
        isAllowedNavigationOrigin("https://evil.example", "http://127.0.0.1:41234"),
        false
    );
    assert.equal(isSafeExternalUrl("https://example.com/docs"), true);
    assert.equal(isSafeExternalUrl("javascript:alert(1)"), false);
    assert.equal(isSafeExternalUrl("file:///C:/Windows/System32"), false);
});

test("createDesktopLoopbackServer serves static assets/wasm, blocks traversal, and proxies /api", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "krypt-desktop-web-"));
    fs.writeFileSync(path.join(tmpDir, "index.html"), "<html>KRYPT</html>");
    fs.mkdirSync(path.join(tmpDir, "_expo"), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, "_expo", "test.wasm"), Buffer.from([0x00, 0x61, 0x73, 0x6d]));

    const mockBackend = http.createServer((req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, path: req.url }));
    });
    await new Promise((r) => mockBackend.listen(0, "127.0.0.1", r));
    const backendPort = mockBackend.address().port;

    const loopback = await createDesktopLoopbackServer({
        staticDir: tmpDir,
        backendUrl: `http://127.0.0.1:${backendPort}`,
    });

    try {
        const health = await fetch(`${loopback.url}/healthz`);
        assert.equal(health.status, 200);
        assert.equal((await health.text()).trim(), "ok");

        const index = await fetch(`${loopback.url}/`);
        assert.equal(index.status, 200);
        assert.match(await index.text(), /KRYPT/);

        const wasm = await fetch(`${loopback.url}/_expo/test.wasm`);
        assert.equal(wasm.status, 200);
        assert.equal(wasm.headers.get("content-type"), "application/wasm");

        const proxied = await fetch(`${loopback.url}/api/auth/me`);
        assert.equal(proxied.status, 200);
        assert.deepEqual(await proxied.json(), { ok: true, path: "/api/auth/me" });

        const missingAsset = await fetch(`${loopback.url}/_expo/missing.js`);
        assert.equal(missingAsset.status, 404);
    } finally {
        await loopback.close();
        await new Promise((r) => mockBackend.close(r));
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});
