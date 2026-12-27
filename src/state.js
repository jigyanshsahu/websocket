import { config } from "./config.js";

// Legacy CLI state: clientId -> { ws, userId, publicKey }
export const clients = new Map();
// Legacy CLI state: userid -> clientId
export const userIds = new Map();
// Legacy CLI state: conversation key (sorted "idA::idB") -> recent private message history (capped)
export const privateHistory = new Map();

// Authenticated app WebSocket sessions: userId -> Set<WebSocket>
export const authUserSockets = new Map();

export function addAuthSocket(userId, ws) {
    let sockets = authUserSockets.get(userId);
    if (!sockets) {
        sockets = new Set();
        authUserSockets.set(userId, sockets);
    }
    const wasOffline = sockets.size === 0;
    sockets.add(ws);
    return wasOffline;
}

export function removeAuthSocket(userId, ws) {
    const sockets = authUserSockets.get(userId);
    if (!sockets) return false;
    sockets.delete(ws);
    if (sockets.size === 0) {
        authUserSockets.delete(userId);
        return true; // became offline
    }
    return false;
}

export function isAuthUserOnline(userId) {
    const sockets = authUserSockets.get(userId);
    return Boolean(sockets && sockets.size > 0);
}

export function getAuthUserSockets(userId) {
    return authUserSockets.get(userId) || new Set();
}

export function getOnlineAuthUserIds() {
    return Array.from(authUserSockets.keys());
}

export function resolveIdentity(clientId) {
    const entry = clients.get(clientId);
    return entry ? (entry.userId || clientId) : clientId;
}

export function conversationKey(idA, idB) {
    return [idA, idB].sort().join("::");
}

export function addPrivateHistory(idA, idB, entry) {
    const key = conversationKey(idA, idB);
    let hist = privateHistory.get(key);
    if (!hist) {
        hist = [];
        privateHistory.set(key, hist);
    }
    hist.push(entry);
    if (hist.length > config.maxHistory) hist.shift();
}

export function getUsersList() {
    return Array.from(userIds.keys());
}

export function getPublicKeysList() {
    return Array.from(userIds.entries()).flatMap(([userid, clientId]) => {
        const publicKey = clients.get(clientId)?.publicKey;
        return publicKey ? [{ userid, clientId, publicKey }] : [];
    });
}

export function getStats() {
    return {
        connections: clients.size,
        users: userIds.size,
        authenticatedUsers: authUserSockets.size,
        privateHistoryCount: privateHistory.size,
        uptimeSeconds: Math.floor(process.uptime()),
    };
}
