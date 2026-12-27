import { WebSocketServer, WebSocket } from "ws";
import { randomUUID } from "crypto";
import { config } from "./config.js";
import {
    parseCookies,
    toPublicUser,
    verifySessionToken,
} from "./auth.js";
import {
    createMessage,
    getConversationPeerIds,
    isBlockedBetween,
    mapMessageRow,
    markConversationRead,
    markIncomingDeliveredForUser,
    updateUserLastSeen,
} from "./chat.js";
import {
    addAuthSocket,
    authUserSockets,
    clients,
    userIds,
    privateHistory,
    resolveIdentity,
    conversationKey,
    addPrivateHistory,
    getAuthUserSockets,
    getOnlineAuthUserIds,
    getUsersList,
    getPublicKeysList,
    isAuthUserOnline,
    removeAuthSocket,
} from "./state.js";

function send(ws, payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
    }
}

function sendError(ws, message, extra = {}) {
    send(ws, { type: "error", message, ...extra });
}

// Coerce raw `message` event payload into a single Buffer for reliable size checks and parsing.
function toBuffer(message) {
    if (Buffer.isBuffer(message)) return message;
    if (message instanceof ArrayBuffer) return Buffer.from(message);
    if (Array.isArray(message)) return Buffer.concat(message.map(toBuffer));
    return Buffer.from(String(message));
}

function extractUpgradeToken(req) {
    if (!req) return null;
    try {
        const parsed = new URL(req.url || "/", "http://localhost");
        const queryToken = parsed.searchParams.get("token");
        if (queryToken) return queryToken;
    } catch {
        // Ignore malformed URL
    }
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

export function emitMessageToParticipants({ row, senderId, peerId }) {
    const conversationId = row.conversation_id;
    sendToUserSockets(senderId, {
        type: "message",
        conversationId,
        message: mapMessageRow(row, senderId),
    });
    if (peerId && peerId !== senderId) {
        sendToUserSockets(peerId, {
            type: "message",
            conversationId,
            message: mapMessageRow(row, peerId),
        });
    }
}

export function emitReadReceiptToParticipants({
    conversationId,
    readerId,
    peerId,
    messageIds = [],
}) {
    const payload = {
        type: "readReceipt",
        conversationId,
        readerId,
        messageIds,
    };
    sendToUserSockets(readerId, payload);
    if (peerId && peerId !== readerId) {
        sendToUserSockets(peerId, payload);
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

function sendPrivateHistory(ws, myId, targetId) {
    const key = conversationKey(myId, targetId);
    const hist = privateHistory.get(key) || [];
    send(ws, { type: "history", targetId, messages: hist });
}

export function attachWebSocketServer(server) {
    const wss = new WebSocketServer({
        server,
        maxPayload: config.maxMessageSize,
    });

    function broadcastAll(payload) {
        const data = JSON.stringify(payload);
        wss.clients.forEach((ws) => {
            if (ws.readyState === WebSocket.OPEN) {
                ws.send(data);
            }
        });
    }

    function broadcastUserList() {
        broadcastAll({ type: "users", users: getUsersList() });
    }

    function broadcastPublicKeys() {
        broadcastAll({ type: "publicKeys", keys: getPublicKeysList() });
    }

    wss.on("connection", (ws, req) => {
        const clientId = randomUUID();
        let legacyUserId = null;
        let authUserId = null;
        let isLegacyMode = false;

        ws.isAlive = true;
        ws._kryptSocketId = clientId;

        async function authenticateWithToken(token) {
            const verified = await verifySessionToken(token);
            if (!verified) {
                return null;
            }
            const { user } = verified;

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

        const upgradeToken = extractUpgradeToken(req);
        const initAuthPromise = upgradeToken
            ? authenticateWithToken(upgradeToken).catch(() => null)
            : Promise.resolve(null);

        if (!upgradeToken) {
            isLegacyMode = true;
            clients.set(clientId, { ws, userId: null, publicKey: null });
            send(ws, {
                type: "welcome",
                clientId,
                message:
                    "Choose a userid before sending messages: { type: 'setUserid', userid: 'yourname' }",
            });
        }

        ws.on("pong", () => {
            ws.isAlive = true;
        });

        ws.on("message", async (message) => {
            await initAuthPromise;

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

            // App authentication via frame
            if (data.type === "auth") {
                const user = await authenticateWithToken(data.token).catch(() => null);
                if (!user) {
                    sendError(ws, "Authentication failed");
                    return;
                }
                if (isLegacyMode) {
                    isLegacyMode = false;
                    clients.delete(clientId);
                }
                return;
            }

            // Authenticated app messaging protocol
            if (authUserId) {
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

                    const result = await createMessage({
                        conversationId: data.conversationId,
                        senderId: authUserId,
                        text: data.text,
                        clientMsgId: data.clientMsgId,
                        recipientOnline: isAuthUserOnline(access.peerId),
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
                            conversationId: result.row.conversation_id,
                            message: mapMessageRow(result.row, authUserId),
                        });
                    } else {
                        emitMessageToParticipants({
                            row: result.row,
                            senderId: authUserId,
                            peerId: result.peerId,
                        });
                    }
                    return;
                }

                if (data.type === "typing") {
                    const access = await getConversationPeerIds(
                        data.conversationId,
                        authUserId
                    );
                    if (!access || !access.peerId) return;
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
                            messageIds: res.updatedIds,
                        });
                    }
                    return;
                }

                if (data.type === "ping") {
                    send(ws, { type: "pong" });
                    return;
                }

                if (RTC_SIGNAL_TYPES.has(data.type)) {
                    const access = await getConversationPeerIds(
                        data.conversationId,
                        authUserId
                    );
                    if (!access || !access.peerId) {
                        send(ws, {
                            type: "rtc:error",
                            conversationId: data.conversationId,
                            callId: data.callId,
                            transferId: data.transferId,
                            message: "Conversation not found",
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
                        send(ws, {
                            type: "rtc:error",
                            conversationId: data.conversationId,
                            callId: data.callId,
                            transferId: data.transferId,
                            message: "Recipient is currently offline",
                        });
                        return;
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
            }

            // Legacy CLI protocol (client.js)
            if (!clients.has(clientId)) {
                isLegacyMode = true;
                clients.set(clientId, { ws, userId: null, publicKey: null });
            }

            if (data.type === "setUserid") {
                const { userid } = data;
                if (!userid || typeof userid !== "string") {
                    sendError(ws, "userid is required");
                    return;
                }
                if (userIds.has(userid)) {
                    sendError(ws, "userid already taken");
                    return;
                }
                if (legacyUserId) {
                    userIds.delete(legacyUserId);
                }

                legacyUserId = userid;
                userIds.set(userid, clientId);
                clients.get(clientId).userId = legacyUserId;

                send(ws, { type: "success", message: `Userid set to ${userid}` });
                broadcastUserList();
                broadcastPublicKeys();
                return;
            }

            // Store and relay client public keys only; private keys never leave clients.
            if (data.type === "setPublicKey") {
                if (typeof data.publicKey !== "string" || !legacyUserId) {
                    sendError(ws, "Set a userid and provide a public key first");
                    return;
                }
                clients.get(clientId).publicKey = data.publicKey;
                broadcastPublicKeys();
                return;
            }

            if (data.type === "getUsers") {
                send(ws, { type: "users", users: getUsersList() });
                return;
            }

            if (data.type === "getHistory") {
                const { targetId } = data;
                if (!targetId || typeof targetId !== "string") {
                    sendError(ws, "targetId is required");
                    return;
                }
                const targetClientId = userIds.get(targetId) ?? targetId;
                const targetIdentity = resolveIdentity(targetClientId);
                const myIdentity = legacyUserId || clientId;
                sendPrivateHistory(ws, myIdentity, targetIdentity);
                return;
            }

            // Legacy private message
            const senderId = legacyUserId || clientId;
            const receiverClientId = userIds.get(data.targetId) ?? data.targetId;
            const receiverEntry = clients.get(receiverClientId);
            const receiver = receiverEntry?.ws;
            const receiverIdentity = resolveIdentity(receiverClientId);

            if (receiver && receiver.readyState === WebSocket.OPEN) {
                const hasEncrypted =
                    data.encrypted && typeof data.encrypted.ciphertext === "string";
                const hasPlaintext = typeof data.message === "string";

                if (!hasEncrypted && !hasPlaintext) {
                    sendError(ws, "message or encrypted payload is required");
                    return;
                }

                const entry = {
                    type: "private",
                    senderId,
                    receiverId: receiverIdentity,
                    ...(hasEncrypted ? { encrypted: data.encrypted } : { message: data.message }),
                    timestamp: Date.now(),
                };
                send(receiver, entry);
                addPrivateHistory(senderId, receiverIdentity, entry);
                send(ws, { type: "success", message: "Message sent successfully" });
            } else {
                sendError(ws, "Client not found or disconnected");
            }
        });

        ws.on("close", () => {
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

            if (isLegacyMode || clients.has(clientId)) {
                if (legacyUserId) {
                    userIds.delete(legacyUserId);
                }
                clients.delete(clientId);
                broadcastUserList();
                broadcastPublicKeys();
            }
            console.log("Disconnected:", authUserId || clientId);
        });

        ws.on("error", (err) => {
            console.error("WebSocket error:", authUserId || clientId, err.message);
        });
    });

    // Heartbeat: detect and drop dead connections so the client map stays accurate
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
