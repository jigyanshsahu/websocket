import test from "node:test";
import assert from "node:assert/strict";
import http from "http";
import { WebSocket } from "ws";
import { getIceServers, loadConfig } from "../src/config.js";
import { maskPhone, redactValue } from "../src/logger.js";
import {
    createRateLimiter,
    createSocketRateLimiter,
} from "../src/middleware/rateLimit.js";
import { createTwilioOtpProvider } from "../src/services/otp.js";
import { createApp } from "../src/app.js";
import { signToken } from "../src/services/auth.js";
import { saveLocalEncryptedBlob } from "../src/services/media.js";
import { runDatabaseCleanup } from "../src/services/cleanup.js";
import { attachWebSocketServer } from "../src/ws/websocket.js";

test("loadConfig fails fast in production when secrets, CORS, or OTP provider are insecure", () => {
    assert.throws(
        () =>
            loadConfig({
                NODE_ENV: "production",
                CORS_ORIGIN: "https://krypt.app",
                OTP_PROVIDER: "twilio",
                TWILIO_ACCOUNT_SID: "AC123",
                TWILIO_AUTH_TOKEN: "tok",
                TWILIO_FROM_NUMBER: "+15550001111",
            }),
        /AUTH_SECRET/
    );

    assert.throws(
        () =>
            loadConfig({
                NODE_ENV: "production",
                AUTH_SECRET: "a-very-long-production-secret-32chars!",
                CORS_ORIGIN: "*",
                OTP_PROVIDER: "twilio",
                TWILIO_ACCOUNT_SID: "AC123",
                TWILIO_AUTH_TOKEN: "tok",
                TWILIO_FROM_NUMBER: "+15550001111",
            }),
        /CORS_ORIGIN/
    );

    assert.throws(
        () =>
            loadConfig({
                NODE_ENV: "production",
                AUTH_SECRET: "a-very-long-production-secret-32chars!",
                CORS_ORIGIN: "https://krypt.app",
                OTP_PROVIDER: "dev",
            }),
        /OTP_PROVIDER/
    );

    const valid = loadConfig({
        NODE_ENV: "production",
        AUTH_SECRET: "a-very-long-production-secret-32chars!",
        CORS_ORIGIN: "https://krypt.app,https://app.krypt.app",
        OTP_PROVIDER: "twilio",
        TWILIO_ACCOUNT_SID: "AC123",
        TWILIO_AUTH_TOKEN: "tok",
        TWILIO_FROM_NUMBER: "+15550001111",
        S3_ENDPOINT: "https://r2.example.com",
        S3_BUCKET: "krypt-media",
        S3_ACCESS_KEY: "ak",
        S3_SECRET_KEY: "sk",
        PUSH_ENABLED: "true",
        VAPID_PUBLIC_KEY: "pub",
        VAPID_PRIVATE_KEY: "priv",
    });
    assert.equal(valid.isProduction, true);
    assert.deepEqual(valid.corsOrigins, [
        "https://krypt.app",
        "https://app.krypt.app",
    ]);
    assert.equal(valid.trustProxy, 1);
});

test("getIceServers supports ephemeral coturn HMAC credentials when TURN_SECRET is set", () => {
    const servers = getIceServers("user-abc", {
        TURN_URL: "turn:turn.krypt.app:3478",
        TURN_SECRET: "coturn-shared-secret",
        TURN_CREDENTIAL_TTL_SECONDS: "600",
    });
    const turn = servers.find((s) => s.urls === "turn:turn.krypt.app:3478");
    assert.ok(turn);
    assert.match(turn.username, /^\d+:user-abc$/);
    assert.ok(typeof turn.credential === "string" && turn.credential.length > 10);
});

test("createRateLimiter and createSocketRateLimiter enforce request caps", () => {
    const limiter = createRateLimiter({ windowMs: 10_000, max: 2 });
    assert.equal(limiter.consume("ip-1").allowed, true);
    assert.equal(limiter.consume("ip-1").allowed, true);
    const blocked = limiter.consume("ip-1");
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.remaining, 0);

    const wsAllow = createSocketRateLimiter({ windowMs: 10_000, maxEvents: 2 });
    assert.equal(wsAllow(), true);
    assert.equal(wsAllow(), true);
    assert.equal(wsAllow(), false);
});

test("logger redacts sensitive fields and masks phone numbers", () => {
    assert.equal(maskPhone("+15550192834"), "+155***2834");
    const redacted = redactValue({
        token: "jwt-secret",
        demoCode: "123456",
        phone: "+15550192834",
        nested: { authorization: "Bearer abc" },
    });
    assert.equal(redacted.token, "[REDACTED]");
    assert.equal(redacted.demoCode, "[REDACTED]");
    assert.equal(redacted.phone, "+155***2834");
    assert.equal(redacted.nested.authorization, "[REDACTED]");
});

test("createTwilioOtpProvider sends SMS via Twilio REST API", async () => {
    let calledUrl = "";
    let calledInit = null;
    const provider = createTwilioOtpProvider({
        accountSid: "AC123",
        authToken: "secret-tok",
        fromNumber: "+15550009999",
        fetchImpl: async (url, init) => {
            calledUrl = url;
            calledInit = init;
            return { ok: true, status: 201 };
        },
    });
    await provider.sendOtp("+15550192834", "482910");
    assert.match(calledUrl, /AC123\/Messages\.json$/);
    assert.equal(calledInit.method, "POST");
    assert.match(calledInit.headers.Authorization, /^Basic /);
    assert.match(calledInit.body, /482910/);
});

test("legacy routes are removed and unauthenticated WebSocket connections are closed", async () => {
    const app = createApp();
    const server = http.createServer(app);
    const { closeWebSocketServer } = attachWebSocketServer(server);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;

    try {
        for (const removedPath of [
            "/api/stats",
            "/api/users",
            "/api/contacts/00000000-0000-4000-8000-000000000001/toggle",
        ]) {
            const res = await fetch(`http://127.0.0.1:${port}${removedPath}`, {
                method: removedPath.includes("toggle") ? "POST" : "GET",
            });
            assert.equal(
                res.status,
                404,
                `${removedPath} should be removed (404)`
            );
        }

        // Unauthenticated protected REST routes must return 401
        for (const [method, apiPath] of [
            ["GET", "/api/auth/me"],
            ["GET", "/api/conversations"],
            ["GET", "/api/users/discover"],
            ["GET", "/api/connections/pending"],
            ["GET", "/api/keys/backup"],
            ["GET", "/api/notifications/subscriptions"],
            ["POST", "/api/media/presign-upload"],
            ["PUT", "/api/conversations/00000000-0000-4000-8000-000000000001/sender-keys"],
        ]) {
            const res = await fetch(`http://127.0.0.1:${port}${apiPath}`, { method });
            assert.equal(
                res.status,
                401,
                `${method} ${apiPath} should require authentication (401)`
            );
        }

        // Sending a message without first authenticating must close with 4001
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?token=ignored-query-token`);
        const closed = await new Promise((resolve) => {
            ws.once("open", () => {
                ws.send(JSON.stringify({ type: "getUsers" }));
            });
            ws.once("close", (code) => resolve(code));
        });
        assert.equal(closed, 4001);
    } finally {
        await new Promise((resolve) =>
            closeWebSocketServer(() => server.close(resolve))
        );
    }
});

test("saveLocalEncryptedBlob enforces signed upload token maxBytes quota", async () => {
    const uploadToken = signToken(
        {
            type: "media_upload",
            sub: "00000000-0000-4000-8000-000000000001",
            key: "attachments/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.enc",
            maxBytes: 128,
        },
        60_000
    );
    const oversized = Buffer.alloc(4096, 1);
    const res = await saveLocalEncryptedBlob(uploadToken, oversized);
    assert.equal(res.status, 413);
    assert.match(res.error, /authorized upload size/i);
});


test("loadConfig fails fast in production when Resend, S3, or VAPID env vars are missing", () => {
    const baseProd = {
        NODE_ENV: "production",
        AUTH_SECRET: "x".repeat(40),
        CORS_ORIGIN: "https://krypt.app",
        OTP_PROVIDER: "resend",
        RESEND_API_KEY: "re_123",
        EMAIL_FROM: "noreply@krypt.app",
        S3_ENDPOINT: "https://r2.example.com",
        S3_BUCKET: "krypt-media",
        S3_ACCESS_KEY: "ak",
        S3_SECRET_KEY: "sk",
        PUSH_ENABLED: "true",
        VAPID_PUBLIC_KEY: "pub",
        VAPID_PRIVATE_KEY: "priv",
    };

    assert.doesNotThrow(() => loadConfig(baseProd));
    assert.throws(() => loadConfig({ ...baseProd, RESEND_API_KEY: "" }), /RESEND_API_KEY/);
    assert.throws(() => loadConfig({ ...baseProd, S3_BUCKET: "" }), /S3_BUCKET/);
    assert.throws(() => loadConfig({ ...baseProd, VAPID_PRIVATE_KEY: "" }), /VAPID_PRIVATE_KEY/);
});

test("runDatabaseCleanup purges expired OTPs, revoked/stale sessions, and old used OPKs", async () => {
    const calls = {};
    const mockDb = {
        otpChallenge: {
            deleteMany: async (args) => {
                calls.otp = args;
                return { count: 2 };
            },
        },
        userSession: {
            deleteMany: async (args) => {
                calls.session = args;
                return { count: 3 };
            },
        },
        oneTimePreKey: {
            deleteMany: async (args) => {
                calls.opk = args;
                return { count: 4 };
            },
        },
    };
    const res = await runDatabaseCleanup({ db: mockDb, now: new Date("2026-12-31T12:00:00Z") });
    assert.deepEqual(res, { deletedOtps: 2, deletedSessions: 3, deletedUsedOpks: 4 });
    assert.ok(calls.otp.where.expiresAt.lt instanceof Date);
    assert.ok(Array.isArray(calls.session.where.OR));
    assert.ok(calls.opk.where.usedAt.lt instanceof Date);
});
