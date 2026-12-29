import crypto from "crypto";
import fs from "fs";
import path from "path";
import * as webPushNamespace from "web-push";
const webPush = webPushNamespace.default || webPushNamespace;
import { config } from "../config.js";
import { prisma } from "../db.js";
import { logger } from "../logger.js";
import { hasForegroundSocket } from "../ws/presence.js";
import { isUuid } from "./chat.js";

const VALID_PLATFORMS = new Set(["web", "ios", "android"]);
const VALID_PROVIDERS = new Set(["webpush", "expo", "fcm", "apns"]);

let cachedVapidKeys = null;

function resolveVapidKeys() {
    if (config.vapidPublicKey && config.vapidPrivateKey) {
        return {
            publicKey: config.vapidPublicKey,
            privateKey: config.vapidPrivateKey,
        };
    }

    if (cachedVapidKeys) {
        return cachedVapidKeys;
    }

    if (config.isProduction) {
        return null;
    }

    const keyFile = path.resolve(config.vapidKeyFile);
    try {
        if (fs.existsSync(keyFile)) {
            const parsed = JSON.parse(fs.readFileSync(keyFile, "utf8"));
            if (parsed?.publicKey && parsed?.privateKey) {
                cachedVapidKeys = {
                    publicKey: parsed.publicKey,
                    privateKey: parsed.privateKey,
                };
                return cachedVapidKeys;
            }
        }
    } catch {
        // Fall through and generate fresh dev VAPID keys
    }

    const generated = webPush.generateVAPIDKeys();
    cachedVapidKeys = generated;
    try {
        fs.mkdirSync(path.dirname(keyFile), { recursive: true });
        fs.writeFileSync(keyFile, JSON.stringify(generated, null, 2), "utf8");
    } catch {
        // Read-only container fallback: memory cache remains valid for runtime
    }
    return cachedVapidKeys;
}

export function getVapidPublicKey() {
    if (!config.pushEnabled) return "";
    const keys = resolveVapidKeys();
    return keys?.publicKey || "";
}

function validateWebPushSubscription(sub) {
    if (!sub || typeof sub !== "object") return null;
    const endpoint = typeof sub.endpoint === "string" ? sub.endpoint.trim() : "";
    const p256dh = typeof sub.keys?.p256dh === "string" ? sub.keys.p256dh.trim() : "";
    const auth = typeof sub.keys?.auth === "string" ? sub.keys.auth.trim() : "";
    if (!endpoint || !p256dh || !auth) return null;
    try {
        const parsed = new URL(endpoint);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
            return null;
        }
    } catch {
        return null;
    }
    return {
        endpoint,
        expirationTime:
            typeof sub.expirationTime === "number" ? sub.expirationTime : null,
        keys: { p256dh, auth },
    };
}

export async function upsertPushSubscription({
    userId,
    sessionId = null,
    platform,
    provider,
    token,
    subscription = null,
    deviceLabel = "",
}) {
    if (!isUuid(userId)) {
        return { error: "Invalid user", status: 400 };
    }
    const cleanPlatform = String(platform || "").trim().toLowerCase();
    const cleanProvider = String(provider || "").trim().toLowerCase();
    if (!VALID_PLATFORMS.has(cleanPlatform)) {
        return { error: "Unsupported platform", status: 400 };
    }
    if (!VALID_PROVIDERS.has(cleanProvider)) {
        return { error: "Unsupported push provider", status: 400 };
    }

    let cleanToken = typeof token === "string" ? token.trim() : "";
    let cleanSub = null;

    if (cleanProvider === "webpush") {
        cleanSub = validateWebPushSubscription(subscription);
        if (!cleanSub) {
            return { error: "Invalid Web Push subscription payload", status: 400 };
        }
        cleanToken = cleanSub.endpoint;
    } else {
        if (!cleanToken || cleanToken.length < 16 || cleanToken.length > 4096) {
            return { error: "Invalid push device token", status: 400 };
        }
    }

    const cleanLabel = String(deviceLabel || "").trim().slice(0, 120);
    const validSessionId = sessionId && isUuid(sessionId) ? sessionId : null;

    const record = await prisma.pushSubscription.upsert({
        where: {
            userId_provider_token: {
                userId,
                provider: cleanProvider,
                token: cleanToken,
            },
        },
        create: {
            id: crypto.randomUUID(),
            userId,
            sessionId: validSessionId,
            platform: cleanPlatform,
            provider: cleanProvider,
            token: cleanToken,
            subscriptionJson: cleanSub,
            deviceLabel: cleanLabel,
        },
        update: {
            sessionId: validSessionId,
            platform: cleanPlatform,
            subscriptionJson: cleanSub,
            deviceLabel: cleanLabel,
            revokedAt: null,
            updatedAt: new Date(),
        },
    });

    return {
        subscription: {
            id: record.id,
            platform: record.platform,
            provider: record.provider,
            deviceLabel: record.deviceLabel,
            updatedAt: record.updatedAt.toISOString(),
        },
    };
}

export async function revokePushSubscription({
    userId,
    token,
    provider = null,
}) {
    if (!isUuid(userId)) return 0;
    const cleanToken = typeof token === "string" ? token.trim() : "";
    if (!cleanToken) return 0;

    const where = {
        userId,
        token: cleanToken,
        revokedAt: null,
    };
    if (provider && VALID_PROVIDERS.has(String(provider).toLowerCase())) {
        where.provider = String(provider).toLowerCase();
    }

    const res = await prisma.pushSubscription.updateMany({
        where,
        data: { revokedAt: new Date(), updatedAt: new Date() },
    });
    return res.count;
}

export async function revokePushSubscriptionsBySession(sessionId) {
    if (!isUuid(sessionId)) return 0;
    const res = await prisma.pushSubscription.updateMany({
        where: { sessionId, revokedAt: null },
        data: { revokedAt: new Date(), updatedAt: new Date() },
    });
    return res.count;
}

export async function revokeOtherSessionPushSubscriptions(
    userId,
    currentSessionId
) {
    if (!isUuid(userId)) return 0;
    const res = await prisma.pushSubscription.updateMany({
        where: {
            userId,
            revokedAt: null,
            ...(currentSessionId && isUuid(currentSessionId)
                ? { sessionId: { not: currentSessionId } }
                : {}),
        },
        data: { revokedAt: new Date(), updatedAt: new Date() },
    });
    return res.count;
}

export async function listUserPushSubscriptions(userId) {
    if (!isUuid(userId)) return [];
    const rows = await prisma.pushSubscription.findMany({
        where: { userId, revokedAt: null },
        orderBy: { updatedAt: "desc" },
        select: {
            id: true,
            platform: true,
            provider: true,
            deviceLabel: true,
            createdAt: true,
            updatedAt: true,
        },
    });
    return rows.map((row) => ({
        id: row.id,
        platform: row.platform,
        provider: row.provider,
        deviceLabel: row.deviceLabel,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
    }));
}

async function markSubscriptionsRevokedByIds(ids) {
    if (!ids.length) return;
    await prisma.pushSubscription
        .updateMany({
            where: { id: { in: ids } },
            data: { revokedAt: new Date(), updatedAt: new Date() },
        })
        .catch(() => {});
}

export function createPushDispatcher(deps = {}) {
    const webPushClient = deps.webPush || webPush;
    const fetchImpl = deps.fetch || globalThis.fetch;

    return async function dispatchPushToUser({
        userId,
        title,
        body,
        data = {},
        tag = "krypt-general",
        urgency = "normal",
        category = "message",
        skipIfForeground = true,
        foregroundChecker = hasForegroundSocket,
    }) {
        if (!config.pushEnabled || !isUuid(userId)) {
            return { sent: 0, skipped: true };
        }
        if (skipIfForeground && foregroundChecker(userId)) {
            return { sent: 0, skipped: true, reason: "foreground_active" };
        }

        const subs = await prisma.pushSubscription.findMany({
            where: { userId, revokedAt: null },
        });
        if (!subs.length) {
            return { sent: 0, skipped: false };
        }

        let sent = 0;
        const staleIds = [];

        const webPushSubs = subs.filter(
            (s) => s.provider === "webpush" && s.subscriptionJson
        );
        const expoSubs = subs.filter((s) => s.provider === "expo");
        const fcmSubs = subs.filter((s) => s.provider === "fcm");

        // 1. Web Push (VAPID)
        if (webPushSubs.length > 0) {
            const vapidKeys = resolveVapidKeys();
            if (vapidKeys) {
                const payloadStr = JSON.stringify({
                    title,
                    body,
                    tag,
                    data,
                    category,
                });
                const vapidDetails = {
                    subject: config.vapidSubject,
                    publicKey: vapidKeys.publicKey,
                    privateKey: vapidKeys.privateKey,
                };
                await Promise.all(
                    webPushSubs.map(async (sub) => {
                        try {
                            await webPushClient.sendNotification(
                                sub.subscriptionJson,
                                payloadStr,
                                {
                                    TTL: urgency === "high" ? 60 : 86400,
                                    urgency,
                                    vapidDetails,
                                }
                            );
                            sent += 1;
                        } catch (err) {
                            const statusCode = err?.statusCode || err?.status;
                            if (statusCode === 404 || statusCode === 410) {
                                staleIds.push(sub.id);
                            } else {
                                logger.warn("webpush_dispatch_failed", {
                                    userId,
                                    subId: sub.id,
                                    statusCode,
                                    message: err?.message,
                                });
                            }
                        }
                    })
                );
            }
        }

        // 2. Expo Push (FCM Android + APNs iOS)
        if (expoSubs.length > 0 && typeof fetchImpl === "function") {
            const headers = {
                "Content-Type": "application/json",
                Accept: "application/json",
            };
            if (config.expoAccessToken) {
                headers.Authorization = `Bearer ${config.expoAccessToken}`;
            }

            for (let i = 0; i < expoSubs.length; i += 100) {
                const chunk = expoSubs.slice(i, i + 100);
                const messages = chunk.map((sub) => ({
                    to: sub.token,
                    title,
                    body,
                    data,
                    sound: "default",
                    priority: urgency === "high" ? "high" : "default",
                    channelId: category === "call" ? "calls" : "messages",
                }));
                try {
                    const res = await fetchImpl(config.expoPushUrl, {
                        method: "POST",
                        headers,
                        body: JSON.stringify(messages),
                    });
                    const json = await res.json().catch(() => null);
                    const tickets = Array.isArray(json?.data) ? json.data : [];
                    chunk.forEach((sub, idx) => {
                        const ticket = tickets[idx];
                        if (ticket?.status === "ok") {
                            sent += 1;
                        } else if (
                            ticket?.details?.error === "DeviceNotRegistered"
                        ) {
                            staleIds.push(sub.id);
                        }
                    });
                    if (tickets.length === 0 && res.ok) {
                        sent += chunk.length;
                    }
                } catch (err) {
                    logger.warn("expo_push_dispatch_failed", {
                        userId,
                        message: err?.message,
                    });
                }
            }
        }

        // 3. Direct FCM legacy key fallback (when raw FCM token registered)
        if (
            fcmSubs.length > 0 &&
            config.fcmServerKey &&
            typeof fetchImpl === "function"
        ) {
            await Promise.all(
                fcmSubs.map(async (sub) => {
                    try {
                        const res = await fetchImpl(
                            "https://fcm.googleapis.com/fcm/send",
                            {
                                method: "POST",
                                headers: {
                                    "Content-Type": "application/json",
                                    Authorization: `key=${config.fcmServerKey}`,
                                },
                                body: JSON.stringify({
                                    to: sub.token,
                                    priority:
                                        urgency === "high" ? "high" : "normal",
                                    notification: { title, body },
                                    data,
                                }),
                            }
                        );
                        const json = await res.json().catch(() => null);
                        const errCode = json?.results?.[0]?.error;
                        if (
                            errCode === "NotRegistered" ||
                            errCode === "InvalidRegistration"
                        ) {
                            staleIds.push(sub.id);
                        } else if (res.ok) {
                            sent += 1;
                        }
                    } catch (err) {
                        logger.warn("fcm_dispatch_failed", {
                            userId,
                            message: err?.message,
                        });
                    }
                })
            );
        }

        if (staleIds.length > 0) {
            await markSubscriptionsRevokedByIds(staleIds);
        }

        return { sent, revokedStale: staleIds.length };
    };
}

export const dispatchPushToUser = createPushDispatcher();

export async function notifyNewMessagePush({
    row,
    senderId,
    peerId = null,
    participantIds = null,
    isGroup = false,
    conversationTitle = "",
}) {
    try {
        if (!config.pushEnabled) return;
        const targets =
            Array.isArray(participantIds) && participantIds.length > 0
                ? participantIds.filter((uid) => uid && uid !== senderId)
                : peerId && peerId !== senderId
                ? [peerId]
                : [];
        if (targets.length === 0) return;

        const offlineTargets = targets.filter((uid) => !hasForegroundSocket(uid));
        if (offlineTargets.length === 0) return;

        const [sender, peers] = await Promise.all([
            prisma.user.findUnique({
                where: { id: senderId },
                select: { name: true, username: true },
            }),
            prisma.user.findMany({
                where: { id: { in: offlineTargets } },
                select: { id: true, messagePreviews: true },
            }),
        ]);

        const conversationId = row.conversationId ?? row.conversation_id;

        await Promise.all(
            peers.map(async (peer) => {
                const previewsEnabled = peer.messagePreviews !== false;
                const title = !previewsEnabled
                    ? "KRYPT"
                    : isGroup && conversationTitle
                    ? `${conversationTitle}`
                    : sender?.name || "New message";

                let body = "You have a new message";
                if (previewsEnabled) {
                    const senderPrefix =
                        isGroup && sender?.name ? `${sender.name}: ` : "";
                    if (row.ciphertext) {
                        body = row.attachmentMeta
                            ? `${senderPrefix}Sent an encrypted attachment`
                            : `${senderPrefix}New encrypted message`;
                    } else if (typeof row.body === "string" && row.body.trim()) {
                        body = `${senderPrefix}${row.body.trim()}`.slice(0, 120);
                    }
                }

                await dispatchPushToUser({
                    userId: peer.id,
                    title,
                    body,
                    data: {
                        type: "message",
                        conversationId,
                        messageId: row.id,
                    },
                    tag: `krypt-msg-${conversationId}`,
                    urgency: "normal",
                    category: "message",
                });
            })
        );
    } catch (err) {
        logger.warn("notify_new_message_push_failed", {
            peerId,
            message: err?.message,
        });
    }
}

export async function notifyIncomingCallPush({
    callerId,
    peerId,
    conversationId,
    callId,
    mode = "audio",
}) {
    try {
        if (!config.pushEnabled || !peerId || peerId === callerId) return;
        if (hasForegroundSocket(peerId)) return;

        const [caller, peer] = await Promise.all([
            prisma.user.findUnique({
                where: { id: callerId },
                select: { name: true },
            }),
            prisma.user.findUnique({
                where: { id: peerId },
                select: { messagePreviews: true },
            }),
        ]);
        if (!peer) return;

        const previewsEnabled = peer.messagePreviews !== false;
        const title = previewsEnabled
            ? caller?.name || "Incoming call"
            : "KRYPT";
        const body = previewsEnabled
            ? mode === "video"
                ? "Incoming video call"
                : "Incoming audio call"
            : "Incoming encrypted call";

        await dispatchPushToUser({
            userId: peerId,
            title,
            body,
            data: {
                type: "call",
                conversationId,
                callId,
                mode,
            },
            tag: `krypt-call-${conversationId}`,
            urgency: "high",
            category: "call",
        });
    } catch (err) {
        logger.warn("notify_incoming_call_push_failed", {
            peerId,
            message: err?.message,
        });
    }
}

export async function notifyConnectionRequestPush({
    requester,
    recipientId,
    requestId,
}) {
    try {
        if (!config.pushEnabled || !recipientId) return;
        if (hasForegroundSocket(recipientId)) return;

        const peer = await prisma.user.findUnique({
            where: { id: recipientId },
            select: { messagePreviews: true },
        });
        if (!peer) return;

        const previewsEnabled = peer.messagePreviews !== false;
        const title = previewsEnabled ? "New connection request" : "KRYPT";
        const body = previewsEnabled
            ? `${requester?.name || "Someone"} (@${requester?.username || "user"}) wants to connect`
            : "You have a new notification";

        await dispatchPushToUser({
            userId: recipientId,
            title,
            body,
            data: {
                type: "connection_request",
                requestId,
            },
            tag: `krypt-req-${requestId}`,
            urgency: "normal",
            category: "message",
        });
    } catch (err) {
        logger.warn("notify_connection_request_push_failed", {
            recipientId,
            message: err?.message,
        });
    }
}
