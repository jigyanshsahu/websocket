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
        return true;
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
