import { config } from "../config.js";

export const KRYPTBOT_SYSTEM_ID = "00000000-0000-4000-8000-00000000b071";

// Authenticated app WebSocket sessions: userId -> Set<WebSocket>
export const authUserSockets = new Map();

export function addAuthSocket(userId, ws) {
    let sockets = authUserSockets.get(userId);
    if (!sockets) {
        sockets = new Set();
        authUserSockets.set(userId, sockets);
    }
    const wasOffline = sockets.size === 0;
    ws._kryptVisible = true;
    sockets.add(ws);
    return wasOffline;
}

export function setSocketVisibility(ws, visible) {
    if (!ws) return;
    ws._kryptVisible = visible !== false;
}

export function removeAuthSocket(userId, ws) {
    const sockets = authUserSockets.get(userId);
    if (!sockets) return false;
    sockets.delete(ws);
    if (sockets.size === 0) {
        authUserSockets.delete(userId);
        return true;
    }
    return false;
}

export function isAuthUserOnline(userId) {
    if (config.kryptBotEnabled && userId === KRYPTBOT_SYSTEM_ID) {
        return true;
    }
    const sockets = authUserSockets.get(userId);
    return Boolean(sockets && sockets.size > 0);
}

export function hasForegroundSocket(userId) {
    const sockets = authUserSockets.get(userId);
    if (!sockets || sockets.size === 0) return false;
    for (const sock of sockets) {
        if (sock._kryptVisible !== false) {
            return true;
        }
    }
    return false;
}

export function getAuthUserSockets(userId) {
    return authUserSockets.get(userId) || new Set();
}

export function getOnlineAuthUserIds() {
    const ids = Array.from(authUserSockets.keys());
    if (config.kryptBotEnabled && !ids.includes(KRYPTBOT_SYSTEM_ID)) {
        ids.push(KRYPTBOT_SYSTEM_ID);
    }
    return ids;
}
