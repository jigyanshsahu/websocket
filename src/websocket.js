import { WebSocketServer, WebSocket } from "ws";
import { randomUUID } from "crypto";
import { config } from "./config.js";
import {
    clients,
    userIds,
    privateHistory,
    resolveIdentity,
    conversationKey,
    addPrivateHistory,
    getUsersList,
    getPublicKeysList,
} from "./state.js";

function send(ws, payload) {
    if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
    }
}

function sendError(ws, message) {
    send(ws, { type: "error", message });
}

// Coerce raw `message` event payload into a single Buffer for reliable size checks and parsing.
function toBuffer(message) {
    if (Buffer.isBuffer(message)) return message;
    if (message instanceof ArrayBuffer) return Buffer.from(message);
    if (Array.isArray(message)) return Buffer.concat(message.map(toBuffer));
    return Buffer.from(String(message));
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

    wss.on("connection", (ws) => {
        const clientId = randomUUID();
        let userId = null;

        ws.isAlive = true;
        clients.set(clientId, { ws, userId: null, publicKey: null });

        console.log("Connected:", clientId);

        send(ws, {
            type: "welcome",
            clientId,
            message:
                "Choose a userid before sending messages: { type: 'setUserid', userid: 'yourname' }",
        });

        ws.on("pong", () => {
            ws.isAlive = true;
        });

        ws.on("message", (message) => {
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
                if (userId) {
                    userIds.delete(userId);
                }

                userId = userid;
                userIds.set(userid, clientId);
                clients.get(clientId).userId = userId;

                send(ws, { type: "success", message: `Userid set to ${userid}` });
                broadcastUserList();
                broadcastPublicKeys();
                return;
            }

            // Store and relay client public keys only; private keys never leave clients.
            if (data.type === "setPublicKey") {
                if (typeof data.publicKey !== "string" || !userId) {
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
                const myIdentity = userId || clientId;
                sendPrivateHistory(ws, myIdentity, targetIdentity);
                return;
            }

            // Private message
            const senderId = userId || clientId;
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
            if (userId) {
                userIds.delete(userId);
            }
            clients.delete(clientId);
            broadcastUserList();
            broadcastPublicKeys();
            console.log("Disconnected:", clientId);
        });

        ws.on("error", (err) => {
            console.error("WebSocket error:", clientId, err.message);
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
