import { WebSocketServer, WebSocket } from "ws";
import { randomUUID } from "crypto";
import { config } from "../config.js";
import { logger } from "../logger.js";
import { createSocketRateLimiter } from "../middleware/rateLimit.js";
import {
    parseCookies,
    toPublicUser,
    verifySessionToken,
} from "../services/auth.js";
import {
    createMessage,
    deleteMessage,
    editMessage,
    getConversationPeerIds,
    isBlockedBetween,
    mapMessageRow,
    markConversationRead,
    markIncomingDeliveredForUser,
    toggleMessageReaction,
    updateUserLastSeen,
} from "../services/chat.js";
import {
    notifyIncomingCallPush,
    notifyNewMessagePush,
} from "../services/push.js";
import { maybeReplyAsKryptBot } from "../services/kryptbot.js";
import {
    addAuthSocket,
    authUserSockets,
    getAuthUserSockets,
    getOnlineAuthUserIds,
    isAuthUserOnline,
    removeAuthSocket,
    setSocketVisibility,
} from "./presence.js";

function send(ws, payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
    }
}

function sendError(ws, message, extra = {}) {
    send(ws, { type: "error", message, ...extra });
}

function toBuffer(message) {
    if (Buffer.isBuffer(message)) return message;
    if (message instanceof ArrayBuffer) return Buffer.from(message);
    if (Array.isArray(message)) return Buffer.concat(message.map(toBuffer));
    return Buffer.from(String(message));
}

function extractUpgradeCookieToken(req) {
    if (!req) return null;
    const cookies = parseCookies(req.headers?.cookie || "");
    return cookies[config.sessionCookieName] || null;
}

function sendToUserSockets(userId, payload) {
    const sockets = getAuthUserSockets(userId);
    sockets.forEach((clientWs) => {
        send(clientWs, payload);
    });
}

export function emitToUser(userId, payload) {
    sendToUserSockets(userId, payload);
}

const RTC_SIGNAL_TYPES = new Set([
    "rtc:call-invite",
    "rtc:call-accept",
    "rtc:call-reject",
    "rtc:call-hangup",
    "rtc:offer",
    "rtc:answer",
    "rtc:ice",
    "rtc:file-offer",
    "rtc:file-accept",
    "rtc:file-reject",
    "rtc:file-cancel",
]);

function sendToTargetSocketOrUser(userId, targetSocketId, payload) {
    if (targetSocketId) {
        const sockets = getAuthUserSockets(userId);
        for (const sock of sockets) {
            if (sock._kryptSocketId === targetSocketId) {
                send(sock, payload);
                return;
            }
        }
    }
    sendToUserSockets(userId, payload);
}

function broadcastPresence(payload) {
    const raw = JSON.stringify(payload);
    authUserSockets.forEach((sockets) => {
        sockets.forEach((clientWs) => {
            if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(raw);
            }
        });
    });
}

function collectParticipantTargets(primaryUserId, peerId = null, participantIds = null) {
    const targets = new Set();
    if (primaryUserId) targets.add(primaryUserId);
    if (Array.isArray(participantIds) && participantIds.length > 0) {
        for (const uid of participantIds) {
            if (uid) targets.add(uid);
        }
    } else if (peerId) {
        targets.add(peerId);
    }
    return Array.from(targets);
}

export function emitMessageToParticipants({
    row,
    senderId,
    peerId = null,
    participantIds = null,
    isGroup = false,
    conversationTitle = "",
}) {
    const conversationId = row.conversationId ?? row.conversation_id;
    const targets = collectParticipantTargets(senderId, peerId, participantIds);
    for (const targetId of targets) {
        sendToUserSockets(targetId, {
            type: "message",
            conversationId,
            message: mapMessageRow(row, targetId),
        });
    }
    if (targets.some((uid) => uid !== senderId)) {
        void notifyNewMessagePush({
            row,
            senderId,
            peerId,
            participantIds: targets,
            isGroup,
            conversationTitle,
        });
    }
}

export function emitMessageEditToParticipants({
    row,
    senderId,
    peerId = null,
    participantIds = null,
}) {
    const conversationId = row.conversationId ?? row.conversation_id;
    for (const targetId of collectParticipantTargets(
        senderId,
        peerId,
        participantIds
    )) {
        sendToUserSockets(targetId, {
            type: "message:edit",
            conversationId,
            message: mapMessageRow(row, targetId),
        });
    }
}

export function emitMessageDeleteToParticipants({
    row,
    senderId,
    peerId = null,
    participantIds = null,
}) {
    const conversationId = row.conversationId ?? row.conversation_id;
    for (const targetId of collectParticipantTargets(
        senderId,
        peerId,
        participantIds
    )) {
        sendToUserSockets(targetId, {
            type: "message:delete",
            conversationId,
            message: mapMessageRow(row, targetId),
        });
    }
}

function buildReactionsForViewer(reactionsRaw, viewerUserId) {
    const byEmoji = new Map();
    for (const r of reactionsRaw || []) {
        let entry = byEmoji.get(r.emoji);
        if (!entry) {
            entry = { emoji: r.emoji, count: 0, reactedByMe: false, userIds: [] };
            byEmoji.set(r.emoji, entry);
        }
        entry.count += 1;
        entry.userIds.push(r.userId);
        if (r.userId === viewerUserId) entry.reactedByMe = true;
    }
    return Array.from(byEmoji.values());
}

export function emitMessageReactionToParticipants({
    conversationId,
    messageId,
    actorId,
    peerId = null,
    participantIds = null,
    reactionsRaw = [],
}) {
    for (const targetId of collectParticipantTargets(
        actorId,
        peerId,
        participantIds
    )) {
        sendToUserSockets(targetId, {
            type: "message:reaction",
            conversationId,
            messageId,
            reactions: buildReactionsForViewer(reactionsRaw, targetId),
        });
    }
}

export function emitReadReceiptToParticipants({
    conversationId,
    readerId,
    peerId = null,
    participantIds = null,
    messageIds = [],
}) {
    const payload = {
        type: "readReceipt",
        conversationId,
        readerId,
        messageIds,
    };
    for (const targetId of collectParticipantTargets(
        readerId,
        peerId,
        participantIds
    )) {
        sendToUserSockets(targetId, payload);
    }
}

export function emitDeliveryReceiptToSender({
    conversationId,
    senderId,
    recipientId,
    messageIds = [],
}) {
    if (!senderId || messageIds.length === 0) return;
    sendToUserSockets(senderId, {
        type: "deliveryReceipt",
        conversationId,
        recipientId,
        messageIds,
    });
}

export function attachWebSocketServer(server) {
    const wss = new WebSocketServer({
        server,
        maxPayload: config.maxMessageSize,
    });

    wss.on("connection", (ws, req) => {
        const clientId = randomUUID();
        let authUserId = null;
        let authTimer = null;
        const allowSocketEvent = createSocketRateLimiter({
            windowMs: 10_000,
            maxEvents: 60,
        });

        ws.isAlive = true;
        ws._kryptSocketId = clientId;

        function clearAuthTimer() {
            if (authTimer) {
                clearTimeout(authTimer);
                authTimer = null;
            }
        }

        async function authenticateWithToken(token) {
            const verified = await verifySessionToken(token);
            if (!verified) {
                return null;
            }
            const { user } = verified;
            clearAuthTimer();

            if (authUserId === user.id) {
                return user;
            }

            if (authUserId) {
                const becameOffline = removeAuthSocket(authUserId, ws);
                if (becameOffline) {
                    broadcastPresence({
                        type: "presence",
                        userId: authUserId,
                        online: false,
                        lastSeen: "Last seen just now",
                    });
                }
            }

            authUserId = user.id;
            const wasOffline = addAuthSocket(authUserId, ws);

            send(ws, {
                type: "authenticated",
                user: toPublicUser(user),
                socketId: clientId,
                onlineUserIds: getOnlineAuthUserIds(),
            });

            if (wasOffline) {
                broadcastPresence({
                    type: "presence",
                    userId: authUserId,
                    online: true,
                });
                markIncomingDeliveredForUser(authUserId)
                    .then((updates) => {
                        updates.forEach((upd) => {
                            emitDeliveryReceiptToSender({
                                conversationId: upd.conversationId,
                                senderId: upd.senderId,
                                recipientId: authUserId,
                                messageIds: upd.messageIds,
                            });
                        });
                    })
                    .catch(() => {});
            }
            return user;
        }

        const upgradeCookieToken = extractUpgradeCookieToken(req);
        const initAuthPromise = upgradeCookieToken
            ? authenticateWithToken(upgradeCookieToken).catch(() => null)
            : Promise.resolve(null);

        authTimer = setTimeout(() => {
            if (!authUserId && ws.readyState === WebSocket.OPEN) {
                sendError(ws, "Authentication timeout");
                ws.close(4001, "Authentication timeout");
            }
        }, config.wsAuthTimeoutMs);
        authTimer.unref();

        ws.on("pong", () => {
            ws.isAlive = true;
        });

        ws.on("message", async (message) => {
            await initAuthPromise;

            if (!allowSocketEvent()) {
                sendError(ws, "Rate limit exceeded");
                return;
            }

            const buf = toBuffer(message);
            if (buf.length > config.maxMessageSize) {
                sendError(ws, "Message too large");
                return;
            }

            let data;
            try {
                data = JSON.parse(buf.toString("utf8"));
            } catch {
                sendError(ws, "Invalid JSON");
                return;
            }

            if (!data || typeof data !== "object" || !data.type) {
                sendError(ws, "Missing message type");
                return;
            }

            if (data.type === "auth") {
                const user = await authenticateWithToken(data.token).catch(
                    () => null
                );
                if (!user) {
                    sendError(ws, "Authentication failed");
                    ws.close(4001, "Authentication failed");
                }
                return;
            }

            if (!authUserId) {
                sendError(ws, "Authentication required");
                ws.close(4001, "Authentication required");
                return;
            }

            if (data.type === "sendMessage") {
                const access = await getConversationPeerIds(
                    data.conversationId,
                    authUserId
                );
                if (!access) {
                    sendError(ws, "Conversation not found", {
                        conversationId: data.conversationId,
                        clientMsgId: data.clientMsgId,
                    });
                    return;
                }

                const recipientOnline = access.isGroup
                    ? access.otherParticipantIds.some((uid) =>
                          isAuthUserOnline(uid)
                      )
                    : isAuthUserOnline(access.peerId);
                const result = await createMessage({
                    conversationId: data.conversationId,
                    senderId: authUserId,
                    text: data.text,
                    ciphertext: data.ciphertext,
                    nonce: data.nonce,
                    senderDeviceId: data.senderDeviceId,
                    keyEnvelopes: data.keyEnvelopes,
                    senderKeyId: data.senderKeyId,
                    senderChainIter: data.senderChainIter,
                    senderSignature: data.senderSignature,
                    replyToId: data.replyToId,
                    attachmentMeta: data.attachmentMeta,
                    clientMsgId: data.clientMsgId,
                    recipientOnline,
                });
                if (result.error) {
                    sendError(ws, result.error, {
                        conversationId: data.conversationId,
                        clientMsgId: data.clientMsgId,
                    });
                    return;
                }

                if (result.deduplicated) {
                    send(ws, {
                        type: "message",
                        conversationId: result.row.conversationId,
                        message: mapMessageRow(result.row, authUserId),
                    });
                } else {
                    emitMessageToParticipants({
                        row: result.row,
                        senderId: authUserId,
                        peerId: result.peerId,
                        participantIds: result.participantIds,
                        isGroup: result.isGroup,
                        conversationTitle: result.conversationTitle,
                    });
                    void maybeReplyAsKryptBot({
                        conversationId: data.conversationId,
                        senderId: authUserId,
                        peerId: result.peerId,
                        text: data.text,
                        emitToUserFn: emitToUser,
                        emitMessageFn: emitMessageToParticipants,
                        isUserOnlineFn: isAuthUserOnline,
                    });
                }
                return;
            }

            if (data.type === "typing") {
                const access = await getConversationPeerIds(
                    data.conversationId,
                    authUserId
                );
                if (!access) return;
                if (access.isGroup) {
                    const typingPayload = {
                        type: "typing",
                        conversationId: data.conversationId,
                        userId: authUserId,
                        isTyping: Boolean(data.isTyping),
                    };
                    for (const uid of access.otherParticipantIds || []) {
                        sendToUserSockets(uid, typingPayload);
                    }
                    return;
                }
                if (!access.peerId) return;
                const blockStatus = await isBlockedBetween(
                    authUserId,
                    access.peerId
                );
                if (blockStatus.anyBlocked) return;

                sendToUserSockets(access.peerId, {
                    type: "typing",
                    conversationId: data.conversationId,
                    userId: authUserId,
                    isTyping: Boolean(data.isTyping),
                });
                return;
            }

            if (data.type === "markRead") {
                const res = await markConversationRead({
                    conversationId: data.conversationId,
                    userId: authUserId,
                    sendReadReceipt: data.sendReadReceipt !== false,
                });
                if (res.error) return;

                if (
                    data.sendReadReceipt !== false &&
                    res.updatedIds.length > 0
                ) {
                    emitReadReceiptToParticipants({
                        conversationId: data.conversationId,
                        readerId: authUserId,
                        peerId: res.peerId,
                        participantIds: res.participantIds,
                        messageIds: res.updatedIds,
                    });
                }
                return;
            }

            if (data.type === "ping") {
                send(ws, { type: "pong" });
                return;
            }

            if (data.type === "appState") {
                setSocketVisibility(ws, Boolean(data.visible));
                return;
            }

            if (data.type === "editMessage") {
                const res = await editMessage({
                    conversationId: data.conversationId,
                    messageId: data.messageId,
                    userId: authUserId,
                    text: data.text,
                    ciphertext: data.ciphertext,
                    nonce: data.nonce,
                    senderDeviceId: data.senderDeviceId,
                    keyEnvelopes: data.keyEnvelopes,
                    senderKeyId: data.senderKeyId,
                    senderChainIter: data.senderChainIter,
                    senderSignature: data.senderSignature,
                });
                if (res.error) {
                    sendError(ws, res.error, {
                        conversationId: data.conversationId,
                        messageId: data.messageId,
                    });
                    return;
                }
                emitMessageEditToParticipants({
                    row: res.row,
                    senderId: authUserId,
                    peerId: res.peerId,
                    participantIds: res.participantIds,
                });
                return;
            }

            if (data.type === "deleteMessage") {
                const res = await deleteMessage({
                    conversationId: data.conversationId,
                    messageId: data.messageId,
                    userId: authUserId,
                });
                if (res.error) {
                    sendError(ws, res.error, {
                        conversationId: data.conversationId,
                        messageId: data.messageId,
                    });
                    return;
                }
                if (!res.alreadyDeleted) {
                    emitMessageDeleteToParticipants({
                        row: res.row,
                        senderId: authUserId,
                        peerId: res.peerId,
                        participantIds: res.participantIds,
                    });
                }
                return;
            }

            if (data.type === "reactMessage") {
                const res = await toggleMessageReaction({
                    conversationId: data.conversationId,
                    messageId: data.messageId,
                    userId: authUserId,
                    emoji: data.emoji,
                    forceAction: data.action || null,
                });
                if (res.error) {
                    sendError(ws, res.error, {
                        conversationId: data.conversationId,
                        messageId: data.messageId,
                    });
                    return;
                }
                emitMessageReactionToParticipants({
                    conversationId: data.conversationId,
                    messageId: data.messageId,
                    actorId: authUserId,
                    peerId: res.peerId,
                    participantIds: res.participantIds,
                    reactionsRaw: res.reactionsRaw,
                });
                return;
            }

            if (RTC_SIGNAL_TYPES.has(data.type)) {
                const access = await getConversationPeerIds(
                    data.conversationId,
                    authUserId
                );
                if (!access) {
                    send(ws, {
                        type: "rtc:error",
                        conversationId: data.conversationId,
                        callId: data.callId,
                        transferId: data.transferId,
                        message: "Conversation not found",
                    });
                    return;
                }
                if (access.isGroup || !access.peerId) {
                    send(ws, {
                        type: "rtc:error",
                        conversationId: data.conversationId,
                        callId: data.callId,
                        transferId: data.transferId,
                        message:
                            "Calls and P2P transfers are only supported in 1-to-1 chats",
                    });
                    return;
                }

                const blockStatus = await isBlockedBetween(
                    authUserId,
                    access.peerId
                );
                if (blockStatus.anyBlocked) {
                    send(ws, {
                        type: "rtc:error",
                        conversationId: data.conversationId,
                        callId: data.callId,
                        transferId: data.transferId,
                        message: "Signaling unavailable because this user is blocked",
                    });
                    return;
                }

                if (
                    !isAuthUserOnline(access.peerId) &&
                    data.type !== "rtc:call-hangup" &&
                    data.type !== "rtc:file-cancel"
                ) {
                    if (data.type === "rtc:call-invite") {
                        void notifyIncomingCallPush({
                            callerId: authUserId,
                            peerId: access.peerId,
                            conversationId: data.conversationId,
                            callId: data.callId,
                            mode: data.mode === "video" ? "video" : "audio",
                        });
                    }
                    send(ws, {
                        type: "rtc:error",
                        conversationId: data.conversationId,
                        callId: data.callId,
                        transferId: data.transferId,
                        message: "Recipient is currently offline",
                    });
                    return;
                }

                if (data.type === "rtc:call-invite") {
                    void notifyIncomingCallPush({
                        callerId: authUserId,
                        peerId: access.peerId,
                        conversationId: data.conversationId,
                        callId: data.callId,
                        mode: data.mode === "video" ? "video" : "audio",
                    });
                }

                const relayed = {
                    ...data,
                    fromUserId: authUserId,
                    fromSocketId: clientId,
                };
                sendToTargetSocketOrUser(
                    access.peerId,
                    data.targetSocketId,
                    relayed
                );

                if (data.type === "rtc:call-accept" && data.callId) {
                    const mySockets = getAuthUserSockets(authUserId);
                    mySockets.forEach((sock) => {
                        if (sock !== ws) {
                            send(sock, {
                                type: "rtc:call-claimed",
                                conversationId: data.conversationId,
                                callId: data.callId,
                                acceptedBySocketId: clientId,
                            });
                        }
                    });
                }
                return;
            }

            sendError(ws, "Unsupported message type");
        });

        ws.on("close", () => {
            clearAuthTimer();
            if (authUserId) {
                const becameOffline = removeAuthSocket(authUserId, ws);
                if (becameOffline) {
                    updateUserLastSeen(authUserId).catch(() => {});
                    broadcastPresence({
                        type: "presence",
                        userId: authUserId,
                        online: false,
                        lastSeen: "Last seen just now",
                    });
                }
            }
            logger.debug("WebSocket disconnected", {
                userId: authUserId || undefined,
                socketId: clientId,
            });
        });

        ws.on("error", (err) => {
            logger.error("WebSocket error", {
                userId: authUserId || undefined,
                socketId: clientId,
                err,
            });
        });
    });

    const heartbeatInterval = setInterval(() => {
        wss.clients.forEach((ws) => {
            if (!ws.isAlive) {
                return ws.terminate();
            }
            ws.isAlive = false;
            ws.ping();
        });
    }, config.heartbeatInterval);

    function closeWebSocketServer(onClosed) {
        clearInterval(heartbeatInterval);
        wss.clients.forEach((ws) => {
            send(ws, { type: "system", message: "Server shutting down" });
            ws.close();
        });
        wss.close(onClosed);
    }

    return { wss, closeWebSocketServer };
}
