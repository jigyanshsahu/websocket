import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import {
    addAuthSocket,
    hasForegroundSocket,
    removeAuthSocket,
    setSocketVisibility,
} from "../src/ws/presence.js";
import { createPushDispatcher, getVapidPublicKey } from "../src/services/push.js";
import { prisma } from "../src/db.js";

test("presence foreground tracking detects backgrounded vs foreground sockets", () => {
    const userId = "11111111-1111-4111-8111-111111111111";
    const sockA = new EventEmitter();
    const sockB = new EventEmitter();

    addAuthSocket(userId, sockA);
    addAuthSocket(userId, sockB);
    assert.equal(hasForegroundSocket(userId), true);

    setSocketVisibility(sockA, false);
    assert.equal(hasForegroundSocket(userId), true);

    setSocketVisibility(sockB, false);
    assert.equal(hasForegroundSocket(userId), false);

    setSocketVisibility(sockA, true);
    assert.equal(hasForegroundSocket(userId), true);

    removeAuthSocket(userId, sockA);
    removeAuthSocket(userId, sockB);
    assert.equal(hasForegroundSocket(userId), false);
});

test("getVapidPublicKey resolves non-empty VAPID key in non-production", () => {
    const key = getVapidPublicKey();
    assert.equal(typeof key, "string");
    assert.ok(key.length > 20);
});

test("createPushDispatcher skips active foreground user and dispatches webpush + expo when backgrounded", async () => {
    const userId = "22222222-2222-4222-8222-222222222222";
    const origFindMany = prisma.pushSubscription.findMany;
    const origUpdateMany = prisma.pushSubscription.updateMany;

    const webCalls = [];
    const fetchCalls = [];
    const revokedWhereArgs = [];

    prisma.pushSubscription.findMany = async () => [
        {
            id: "sub-web-1",
            userId,
            provider: "webpush",
            platform: "web",
            token: "https://push.example.test/1",
            subscriptionJson: {
                endpoint: "https://push.example.test/1",
                keys: { p256dh: "abc", auth: "def" },
            },
        },
        {
            id: "sub-web-gone",
            userId,
            provider: "webpush",
            platform: "web",
            token: "https://push.example.test/gone",
            subscriptionJson: {
                endpoint: "https://push.example.test/gone",
                keys: { p256dh: "abc", auth: "def" },
            },
        },
        {
            id: "sub-expo-1",
            userId,
            provider: "expo",
            platform: "android",
            token: "ExponentPushToken[valid-token-1234567890]",
            subscriptionJson: null,
        },
        {
            id: "sub-expo-stale",
            userId,
            provider: "expo",
            platform: "ios",
            token: "ExponentPushToken[stale-token-1234567890]",
            subscriptionJson: null,
        },
    ];

    prisma.pushSubscription.updateMany = async (args) => {
        revokedWhereArgs.push(args);
        return { count: args?.where?.id?.in?.length || 0 };
    };

    try {
        const dispatch = createPushDispatcher({
            webPush: {
                sendNotification: async (sub, payload) => {
                    webCalls.push({ sub, payload: JSON.parse(payload) });
                    if (sub.endpoint.endsWith("/gone")) {
                        const err = new Error("Gone");
                        err.statusCode = 410;
                        throw err;
                    }
                },
            },
            fetch: async (url, init) => {
                fetchCalls.push({ url, body: JSON.parse(init.body) });
                return {
                    ok: true,
                    json: async () => ({
                        data: [
                            { status: "ok", id: "ticket-1" },
                            {
                                status: "error",
                                details: { error: "DeviceNotRegistered" },
                            },
                        ],
                    }),
                };
            },
        });

        // Foreground skip check
        const skipped = await dispatch({
            userId,
            title: "Clara",
            body: "Hey!",
            foregroundChecker: () => true,
        });
        assert.equal(skipped.skipped, true);
        assert.equal(skipped.sent, 0);

        // Background/offline dispatch
        const sent = await dispatch({
            userId,
            title: "Clara",
            body: "New encrypted message",
            data: { type: "message", conversationId: "conv-1" },
            urgency: "high",
            category: "call",
            foregroundChecker: () => false,
        });

        assert.equal(sent.sent, 2);
        assert.equal(sent.revokedStale, 2);
        assert.equal(webCalls.length, 2);
        assert.equal(fetchCalls.length, 1);
        assert.equal(fetchCalls[0].body.length, 2);
        assert.equal(fetchCalls[0].body[0].channelId, "calls");
        assert.deepEqual(revokedWhereArgs[0].where.id.in.sort(), [
            "sub-expo-stale",
            "sub-web-gone",
        ]);
    } finally {
        prisma.pushSubscription.findMany = origFindMany;
        prisma.pushSubscription.updateMany = origUpdateMany;
    }
});
