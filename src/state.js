import { config } from "./config.js";

// clientId -> { ws, userId, publicKey }
export const clients = new Map();
// userid -> clientId
export const userIds = new Map();
// conversation key (sorted "idA::idB") -> recent private message history (capped)
export const privateHistory = new Map();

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
        privateHistoryCount: privateHistory.size,
        uptimeSeconds: Math.floor(process.uptime()),
    };
}
