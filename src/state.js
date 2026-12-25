import { config } from "./config.js";

// clientId -> { ws, userId, publicKey }
export const clients = new Map();
// userid -> clientId
export const userIds = new Map();
// room name -> Set of clientIds
export const rooms = new Map();
// clientId -> Set of room names
export const clientRooms = new Map();
// room name -> recent message history (capped)
export const roomHistory = new Map();
// conversation key (sorted "idA::idB") -> recent private message history (capped)
export const privateHistory = new Map();

export function joinRoom(clientId, room) {
    if (!rooms.has(room)) rooms.set(room, new Set());
    rooms.get(room).add(clientId);
    if (!clientRooms.has(clientId)) clientRooms.set(clientId, new Set());
    clientRooms.get(clientId).add(room);
}

export function leaveRoom(clientId, room) {
    const members = rooms.get(room);
    if (members) {
        members.delete(clientId);
        if (members.size === 0) rooms.delete(room);
    }
    const clientRoomSet = clientRooms.get(clientId);
    if (clientRoomSet) {
        clientRoomSet.delete(room);
        if (clientRoomSet.size === 0) clientRooms.delete(clientId);
    }
}

export function leaveAllRooms(clientId) {
    const clientRoomSet = clientRooms.get(clientId);
    if (!clientRoomSet) return;
    clientRoomSet.forEach((room) => {
        const members = rooms.get(room);
        if (members) {
            members.delete(clientId);
            if (members.size === 0) rooms.delete(room);
        }
    });
    clientRooms.delete(clientId);
}

export function resolveIdentity(clientId) {
    const entry = clients.get(clientId);
    return entry ? (entry.userId || clientId) : clientId;
}

export function conversationKey(idA, idB) {
    return [idA, idB].sort().join("::");
}

export function addRoomHistory(room, entry) {
    let hist = roomHistory.get(room);
    if (!hist) {
        hist = [];
        roomHistory.set(room, hist);
    }
    hist.push(entry);
    if (hist.length > config.maxHistory) hist.shift();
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

export function getRoomsList() {
    return Array.from(rooms.entries()).map(([name, members]) => ({
        name,
        members: members.size,
    }));
}

export function getRoomUsers(room) {
    const members = rooms.get(room);
    if (!members) return [];
    return Array.from(members).map((cid) => {
        const entry = clients.get(cid);
        return entry ? (entry.userId || cid) : cid;
    });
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
        rooms: rooms.size,
        roomHistoryCount: roomHistory.size,
        privateHistoryCount: privateHistory.size,
        uptimeSeconds: Math.floor(process.uptime()),
    };
}
