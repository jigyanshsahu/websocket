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
