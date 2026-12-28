import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import path from "path";
import http from "http";
import { fileURLToPath } from "url";
import { WebSocket } from "ws";
import { createApp } from "../src/app.js";
import { closeDb, initDb, pingDb, pool, prisma } from "../src/db.js";
import { attachWebSocketServer } from "../src/ws/websocket.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INIT_MIGRATION_PATH = path.resolve(
    __dirname,
    "../prisma/migrations/20261227000000_init/migration.sql"
);
const E2EE_MIGRATION_PATH = path.resolve(
    __dirname,
    "../prisma/migrations/20261227010000_e2ee_media_rich_messages/migration.sql"
);

function randomDigits(len = 7) {
    return String(Math.floor(Math.random() * 10 ** len)).padStart(len, "0");
}

function waitForWsMessage(ws, predicate, timeoutMs = 4000) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            ws.off("message", onMessage);
            reject(new Error("Timed out waiting for WebSocket message"));
        }, timeoutMs);

        function onMessage(raw) {
            let parsed;
            try {
                parsed = JSON.parse(String(raw));
            } catch {
                return;
            }
            if (predicate(parsed)) {
                clearTimeout(timer);
                ws.off("message", onMessage);
                resolve(parsed);
            }
        }

        ws.on("message", onMessage);
    });
}

async function connectWs(wsUrl, token) {
    const ws = new WebSocket(wsUrl);
    const authPromise = waitForWsMessage(ws, (m) => m.type === "authenticated");
    await new Promise((resolve, reject) => {
        ws.once("open", () => {
            ws.send(JSON.stringify({ type: "auth", token }));
            resolve();
        });
        ws.once("error", reject);
    });
    const authEvent = await authPromise;
    return { ws, authEvent };
}

test("PostgreSQL, REST API, and WebSocket integration", async (t) => {
    let dbAvailable = false;
    try {
        await pingDb();
        const sql1 = await fs.readFile(INIT_MIGRATION_PATH, "utf8");
        const sql2 = await fs.readFile(E2EE_MIGRATION_PATH, "utf8");
        await pool.query(sql1);
        await pool.query(sql2);
        await initDb({ seed: true });
        dbAvailable = true;
    } catch {
        dbAvailable = false;
    }

    if (!dbAvailable) {
        if (process.env.REQUIRE_DB_TESTS === "1") {
            assert.fail(
                "PostgreSQL is not reachable at DATABASE_URL while REQUIRE_DB_TESTS=1"
            );
        }
        t.skip(
            "PostgreSQL is not reachable at DATABASE_URL; skipping DB integration tests"
        );
        return;
    }

    const app = createApp();
    const server = http.createServer(app);
    const { closeWebSocketServer } = attachWebSocketServer(server);

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const wsUrl = `ws://127.0.0.1:${port}/ws`;

    const createdUserIds = [];

    async function api(pathName, { method = "GET", token = null, body = null } = {}) {
        const headers = { "Content-Type": "application/json" };
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch(`${baseUrl}${pathName}`, {
            method,
            headers,
            body: body ? JSON.stringify(body) : undefined,
        });
        const json = await res.json().catch(() => ({}));
        return { status: res.status, json };
    }

    async function registerUser(label) {
        const suffix = randomDigits(7);
        const phone = `555${suffix}`;
        const username = `test_${label}_${suffix}`.slice(0, 22);

        const reqOtp = await api("/api/auth/request-otp", {
            method: "POST",
            body: { countryCode: "+1", phone, mode: "register" },
        });
        assert.equal(reqOtp.status, 200);

        const verify = await api("/api/auth/register/verify-otp", {
            method: "POST",
            body: { countryCode: "+1", phone, code: reqOtp.json.demoCode },
        });
        assert.equal(verify.status, 200);
        assert.ok(verify.json.registrationToken);

        const complete = await api("/api/auth/register/complete", {
            method: "POST",
            body: {
                registrationToken: verify.json.registrationToken,
                fullName: `Test ${label}`,
                username,
            },
        });
        assert.equal(complete.status, 201);
        createdUserIds.push(complete.json.user.id);
        return {
            user: complete.json.user,
            token: complete.json.token,
            phone,
        };
    }

    t.after(async () => {
        if (createdUserIds.length > 0) {
            await prisma.conversation
                .deleteMany({
                    where: {
                        participants: {
                            some: { userId: { in: createdUserIds } },
                        },
                    },
                })
                .catch(() => {});
            await prisma.user
                .deleteMany({
                    where: { id: { in: createdUserIds } },
                })
                .catch(() => {});
        }
        await new Promise((resolve) =>
            closeWebSocketServer(() => server.close(resolve))
        );
        await closeDb();
    });

    await t.test("health and readiness endpoints return ok while protected endpoints require auth", async () => {
        const health = await api("/health");
        assert.equal(health.status, 200);
        assert.equal(health.json.status, "ok");

        const ready = await api("/ready");
        assert.equal(ready.status, 200);
        assert.equal(ready.json.status, "ready");

        for (const protectedPath of [
            "/api/auth/me",
            "/api/conversations",
            "/api/users/discover",
            "/api/connections/pending",
            "/api/webrtc/ice-config",
        ]) {
            const res = await api(protectedPath);
            assert.equal(
                res.status,
                401,
                `${protectedPath} should reject unauthenticated requests`
            );
        }

        for (const removedPath of ["/api/stats", "/api/users"]) {
            const res = await api(removedPath);
            assert.equal(res.status, 404);
        }
    });

    const alice = await registerUser("alice");
    const bob = await registerUser("bob");

    await t.test("profile updates persist settings, avatar, and enforce username uniqueness", async () => {
        assert.equal(alice.user.avatar, "");

        const samplePng =
            "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
        const patch = await api("/api/auth/me", {
            method: "PATCH",
            token: alice.token,
            body: {
                bio: "Updated bio",
                avatar: samplePng,
                appearance: "dark",
                readReceipts: false,
                messagePreviews: false,
            },
        });
        assert.equal(patch.status, 200);
        assert.equal(patch.json.user.bio, "Updated bio");
        assert.equal(patch.json.user.avatar, samplePng);
        assert.deepEqual(patch.json.user.settings, {
            appearance: "dark",
            readReceipts: false,
            messagePreviews: false,
        });

        const invalidAvatar = await api("/api/auth/me", {
            method: "PATCH",
            token: alice.token,
            body: { avatar: "javascript:alert(1)" },
        });
        assert.equal(invalidAvatar.status, 400);

        const resetAvatar = await api("/api/auth/me", {
            method: "PATCH",
            token: alice.token,
            body: { avatar: "" },
        });
        assert.equal(resetAvatar.status, 200);
        assert.equal(resetAvatar.json.user.avatar, "");

        const conflict = await api("/api/auth/me", {
            method: "PATCH",
            token: alice.token,
            body: { username: bob.user.username },
        });
        assert.equal(conflict.status, 409);

        const restore = await api("/api/auth/me", {
            method: "PATCH",
            token: alice.token,
            body: { readReceipts: true },
        });
        assert.equal(restore.status, 200);
    });

    await t.test("active sessions can be listed and revoked", async () => {
        // Wait briefly or issue directly since this is the first login OTP for alice
        const reqOtp = await api("/api/auth/request-otp", {
            method: "POST",
            body: { countryCode: "+1", phone: alice.phone, mode: "login" },
        });
        const login2 = await api("/api/auth/login", {
            method: "POST",
            body: {
                countryCode: "+1",
                phone: alice.phone,
                code: reqOtp.json.demoCode,
            },
        });
        assert.equal(login2.status, 200);
        const token2 = login2.json.token;

        const sessionsRes = await api("/api/auth/sessions", {
            token: alice.token,
        });
        assert.equal(sessionsRes.status, 200);
        assert.equal(sessionsRes.json.sessions.length, 2);

        const other = sessionsRes.json.sessions.find((s) => !s.isCurrent);
        assert.ok(other);

        const revokeRes = await api(`/api/auth/sessions/${other.id}`, {
            method: "DELETE",
            token: alice.token,
        });
        assert.equal(revokeRes.status, 200);

        const rejected = await api("/api/auth/me", { token: token2 });
        assert.equal(rejected.status, 401);
    });

    let convId;
    await t.test("direct chat requires mutual connection and supports cursor pagination, clientMsgId idempotency, delivery upgrade, and read receipts", async () => {
        const denied = await api("/api/conversations/direct", {
            method: "POST",
            token: alice.token,
            body: { targetUserId: bob.user.id },
        });
        assert.equal(denied.status, 403);

        const reqRes = await api("/api/connections/request", {
            method: "POST",
            token: alice.token,
            body: { targetUserId: bob.user.id },
        });
        assert.equal(reqRes.status, 201);
        const accRes = await api(
            `/api/connections/${reqRes.json.request.id}/respond`,
            {
                method: "POST",
                token: bob.token,
                body: { action: "accept" },
            }
        );
        assert.equal(accRes.status, 200);

        const direct = await api("/api/conversations/direct", {
            method: "POST",
            token: alice.token,
            body: { targetUserId: bob.user.id },
        });
        assert.equal(direct.status, 200);
        convId = direct.json.conversation.id;

        const clientMsgId = "dedup-msg-1";
        const m1 = await api(`/api/conversations/${convId}/messages`, {
            method: "POST",
            token: alice.token,
            body: { text: "msg 1", clientMsgId },
        });
        assert.equal(m1.status, 201);
        assert.equal(m1.json.message.status, "sent");

        const m1Dup = await api(`/api/conversations/${convId}/messages`, {
            method: "POST",
            token: alice.token,
            body: { text: "msg 1", clientMsgId },
        });
        assert.equal(m1Dup.status, 200);
        assert.equal(m1Dup.json.message.id, m1.json.message.id);

        const m2 = await api(`/api/conversations/${convId}/messages`, {
            method: "POST",
            token: alice.token,
            body: { text: "msg 2" },
        });
        const m3 = await api(`/api/conversations/${convId}/messages`, {
            method: "POST",
            token: alice.token,
            body: { text: "msg 3" },
        });
        assert.equal(m2.status, 201);
        assert.equal(m3.status, 201);

        const bobConvs = await api("/api/conversations", { token: bob.token });
        const bobConv = bobConvs.json.conversations.find((c) => c.id === convId);
        assert.equal(bobConv?.unreadCount, 3);
        assert.equal(bobConv?.unread, true);

        const page1 = await api(
            `/api/conversations/${convId}/messages?limit=2`,
            { token: alice.token }
        );
        assert.equal(page1.status, 200);
        assert.equal(page1.json.hasMore, true);
        assert.deepEqual(
            page1.json.messages.map((m) => m.text),
            ["msg 2", "msg 3"]
        );

        const page2 = await api(
            `/api/conversations/${convId}/messages?limit=2&before=${encodeURIComponent(
                page1.json.nextCursor
            )}`,
            { token: alice.token }
        );
        assert.equal(page2.status, 200);
        assert.equal(page2.json.hasMore, false);
        assert.deepEqual(
            page2.json.messages.map((m) => m.text),
            ["msg 1"]
        );

        const { ws: aliceWs } = await connectWs(wsUrl, alice.token);
        const deliveryPromise = waitForWsMessage(
            aliceWs,
            (m) => m.type === "deliveryReceipt" && m.conversationId === convId
        );
        const { ws: bobWs } = await connectWs(wsUrl, bob.token);
        const deliveryEvt = await deliveryPromise;
        assert.equal(deliveryEvt.messageIds.length, 3);

        const readPromise = waitForWsMessage(
            aliceWs,
            (m) => m.type === "readReceipt" && m.conversationId === convId
        );
        bobWs.send(
            JSON.stringify({
                type: "markRead",
                conversationId: convId,
                sendReadReceipt: true,
            })
        );
        const readEvt = await readPromise;
        assert.equal(readEvt.messageIds.length, 3);

        aliceWs.close();
        bobWs.close();
    });

    await t.test("blocking hides user from Discover, blocks HTTP and WS sends, and unblock restores", async () => {
        const blockRes = await api(`/api/users/${bob.user.id}/block`, {
            method: "POST",
            token: alice.token,
        });
        assert.equal(blockRes.status, 200);
        assert.equal(blockRes.json.blocked, true);

        const discoverRes = await api("/api/users/discover", {
            token: alice.token,
        });
        assert.equal(
            discoverRes.json.contacts.some((c) => c.id === bob.user.id),
            false
        );

        const blockedList = await api("/api/users/blocked", {
            token: alice.token,
        });
        assert.equal(blockedList.status, 200);
        assert.equal(blockedList.json.blockedUsers[0]?.id, bob.user.id);

        const httpBlocked = await api(`/api/conversations/${convId}/messages`, {
            method: "POST",
            token: alice.token,
            body: { text: "should fail" },
        });
        assert.equal(httpBlocked.status, 403);

        const { ws: bobWs } = await connectWs(wsUrl, bob.token);
        const errPromise = waitForWsMessage(
            bobWs,
            (m) => m.type === "error" && m.clientMsgId === "blocked-ws-1"
        );
        bobWs.send(
            JSON.stringify({
                type: "sendMessage",
                conversationId: convId,
                text: "blocked attempt",
                clientMsgId: "blocked-ws-1",
            })
        );
        const errEvt = await errPromise;
        assert.match(errEvt.message, /unavailable|blocked/i);
        bobWs.close();

        const unblockRes = await api(`/api/users/${bob.user.id}/block`, {
            method: "DELETE",
            token: alice.token,
        });
        assert.equal(unblockRes.status, 200);
        assert.equal(unblockRes.json.blocked, false);

        const afterUnblock = await api(`/api/conversations/${convId}/messages`, {
            method: "POST",
            token: alice.token,
            body: { text: "unblocked now" },
        });
        assert.equal(afterUnblock.status, 201);
    });

    await t.test("connection request by username, cancel with WS push, ICE config, and WebRTC signaling relay work end-to-end", async () => {
        const carol = await registerUser("carol");
        const iceRes = await api("/api/webrtc/ice-config", {
            token: alice.token,
        });
        assert.equal(iceRes.status, 200);
        assert.ok(Array.isArray(iceRes.json.iceServers));
        assert.ok(iceRes.json.iceServers.length >= 1);

        const { ws: aliceWs } = await connectWs(wsUrl, alice.token);
        const { ws: bobWs1 } = await connectWs(wsUrl, bob.token);
        const { ws: bobWs2 } = await connectWs(wsUrl, bob.token);
        const { ws: carolWs } = await connectWs(wsUrl, carol.token);

        const connReqPromise = waitForWsMessage(
            carolWs,
            (m) => m.type === "connection:request"
        );
        const sendByHandle = await api("/api/connections/request", {
            method: "POST",
            token: alice.token,
            body: { username: `@${carol.user.username}` },
        });
        assert.equal(sendByHandle.status, 201);
        assert.equal(sendByHandle.json.status, "outgoing_pending");
        const connReqEvt = await connReqPromise;
        assert.equal(connReqEvt.request.peer.id, alice.user.id);

        const carolPending = await api("/api/connections/pending", {
            token: carol.token,
        });
        assert.equal(carolPending.status, 200);
        assert.equal(carolPending.json.incoming.length, 1);

        const cancelPromise = waitForWsMessage(
            carolWs,
            (m) => m.type === "connection:cancelled"
        );
        const cancelRes = await api(
            `/api/connections/${sendByHandle.json.request.id}`,
            {
                method: "DELETE",
                token: alice.token,
            }
        );
        assert.equal(cancelRes.status, 200);
        assert.equal(cancelRes.json.status, "cancelled");
        const cancelEvt = await cancelPromise;
        assert.equal(cancelEvt.peerId, alice.user.id);

        const carolPendingAfter = await api("/api/connections/pending", {
            token: carol.token,
        });
        assert.equal(carolPendingAfter.json.incoming.length, 0);

        const invitePromise = waitForWsMessage(
            bobWs1,
            (m) => m.type === "rtc:call-invite" && m.callId === "call-1"
        );
        aliceWs.send(
            JSON.stringify({
                type: "rtc:call-invite",
                conversationId: convId,
                callId: "call-1",
                mode: "video",
            })
        );
        const inviteEvt = await invitePromise;
        assert.equal(inviteEvt.fromUserId, alice.user.id);

        const acceptCallPromise = waitForWsMessage(
            aliceWs,
            (m) => m.type === "rtc:call-accept" && m.callId === "call-1"
        );
        const claimedPromise = waitForWsMessage(
            bobWs2,
            (m) => m.type === "rtc:call-claimed" && m.callId === "call-1"
        );
        bobWs1.send(
            JSON.stringify({
                type: "rtc:call-accept",
                conversationId: convId,
                callId: "call-1",
                targetSocketId: inviteEvt.fromSocketId,
            })
        );
        await acceptCallPromise;
        await claimedPromise;

        const fileOfferPromise = waitForWsMessage(
            bobWs1,
            (m) => m.type === "rtc:file-offer" && m.transferId === "tx-1"
        );
        aliceWs.send(
            JSON.stringify({
                type: "rtc:file-offer",
                conversationId: convId,
                transferId: "tx-1",
                name: "demo-video.mp4",
                size: 1073741824,
                mimeType: "video/mp4",
            })
        );
        const fileOfferEvt = await fileOfferPromise;
        assert.equal(fileOfferEvt.size, 1073741824);

        await api(`/api/users/${bob.user.id}/block`, {
            method: "POST",
            token: alice.token,
        });
        const rtcErrPromise = waitForWsMessage(
            aliceWs,
            (m) => m.type === "rtc:error" && m.callId === "call-blocked"
        );
        aliceWs.send(
            JSON.stringify({
                type: "rtc:call-invite",
                conversationId: convId,
                callId: "call-blocked",
                mode: "audio",
            })
        );
        const rtcErr = await rtcErrPromise;
        assert.match(rtcErr.message, /blocked/i);

        await api(`/api/users/${bob.user.id}/block`, {
            method: "DELETE",
            token: alice.token,
        });

        aliceWs.close();
        bobWs1.close();
        bobWs2.close();
        carolWs.close();
    });
});
