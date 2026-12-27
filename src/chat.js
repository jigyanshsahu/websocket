import crypto from "crypto";
import { query } from "./db.js";
import { isAuthUserOnline } from "./state.js";

const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value) {
    return typeof value === "string" && UUID_RE.test(value);
}

function formatTime(value) {
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return "Now";
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatListTimestamp(value) {
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return "Now";

    const now = new Date();
    const sameDay =
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate();

    if (sameDay) {
        return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }

    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday =
        d.getFullYear() === yesterday.getFullYear() &&
        d.getMonth() === yesterday.getMonth() &&
        d.getDate() === yesterday.getDate();
    if (isYesterday) {
        return "Yesterday";
    }

    return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function formatLastSeen(value) {
    if (!value) return undefined;
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return undefined;
    const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
    if (diffSec < 60) return "Last seen just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `Last seen ${diffMin}m ago`;
    const diffHrs = Math.floor(diffMin / 60);
    if (diffHrs < 24) return `Last seen ${diffHrs}h ago`;
    const diffDays = Math.floor(diffHrs / 24);
    return `Last seen ${diffDays}d ago`;
}

export function mapMessageRow(row, viewerUserId) {
    return {
        id: row.id,
        conversationId: row.conversation_id,
        senderId: row.sender_id,
        clientMsgId: row.client_msg_id || undefined,
        text: row.body,
        timestamp: formatTime(row.created_at),
        createdAt: new Date(row.created_at).toISOString(),
        isOwn: row.sender_id === viewerUserId,
        status: row.status || "sent",
    };
}

export async function getDiscoverUsers(currentUserId, searchQuery = "") {
    const q = String(searchQuery || "").trim();
    const pattern = `%${q}%`;
    const { rows } = await query(
        `
        SELECT
            u.id,
            u.name,
            u.username,
            u.bio,
            u.avatar,
            (uc.contact_id IS NOT NULL) AS added
        FROM users u
        LEFT JOIN user_contacts uc
            ON uc.owner_id = $1 AND uc.contact_id = u.id
        WHERE u.id <> $1
          AND ($2 = '' OR u.name ILIKE $3 OR u.username ILIKE $3 OR u.bio ILIKE $3)
        ORDER BY (uc.contact_id IS NOT NULL) DESC, u.created_at ASC;
        `,
        [currentUserId, q, pattern]
    );

    return rows.map((row) => ({
        id: row.id,
        name: row.name,
        username: `@${row.username}`,
        bio: row.bio,
        avatar: row.avatar,
        added: Boolean(row.added),
        online: isAuthUserOnline(row.id),
    }));
}

export async function toggleUserContact(ownerId, targetUserId) {
    if (!isUuid(targetUserId) || ownerId === targetUserId) {
        return { error: "Invalid contact user", status: 400 };
    }

    const { rows: targetRows } = await query(
        "SELECT id FROM users WHERE id = $1 LIMIT 1;",
        [targetUserId]
    );
    if (targetRows.length === 0) {
        return { error: "User not found", status: 404 };
    }

    const { rows: existing } = await query(
        "SELECT 1 FROM user_contacts WHERE owner_id = $1 AND contact_id = $2 LIMIT 1;",
        [ownerId, targetUserId]
    );

    if (existing.length > 0) {
        await query(
            "DELETE FROM user_contacts WHERE owner_id = $1 AND contact_id = $2;",
            [ownerId, targetUserId]
        );
        return { added: false };
    }

    await query(
        `
        INSERT INTO user_contacts (owner_id, contact_id)
        VALUES ($1, $2)
        ON CONFLICT DO NOTHING;
        `,
        [ownerId, targetUserId]
    );
    return { added: true };
}

export async function getConversationPeerIds(conversationId, userId) {
    if (!isUuid(conversationId)) return null;
    const { rows } = await query(
        `
        SELECT user_id
        FROM conversation_participants
        WHERE conversation_id = $1;
        `,
        [conversationId]
    );
    const participantIds = rows.map((r) => r.user_id);
    if (!participantIds.includes(userId)) return null;
    const peerId = participantIds.find((id) => id !== userId) || null;
    return { participantIds, peerId };
}

export async function listUserConversations(userId) {
    const { rows } = await query(
        `
        SELECT
            c.id AS conversation_id,
            c.updated_at AS conversation_updated_at,
            me_cp.last_read_at,
            me_cp.cleared_at,
            peer.id AS peer_id,
            peer.name AS peer_name,
            peer.username AS peer_username,
            peer.avatar AS peer_avatar,
            peer.last_seen_at AS peer_last_seen_at,
            latest.id AS latest_id,
            latest.sender_id AS latest_sender_id,
            latest.body AS latest_body,
            latest.created_at AS latest_created_at
        FROM conversation_participants me_cp
        JOIN conversations c
            ON c.id = me_cp.conversation_id
        JOIN conversation_participants peer_cp
            ON peer_cp.conversation_id = c.id AND peer_cp.user_id <> $1
        JOIN users peer
            ON peer.id = peer_cp.user_id
        LEFT JOIN LATERAL (
            SELECT m.id, m.sender_id, m.body, m.created_at
            FROM messages m
            WHERE m.conversation_id = c.id
              AND (me_cp.cleared_at IS NULL OR m.created_at > me_cp.cleared_at)
            ORDER BY m.created_at DESC
            LIMIT 1
        ) latest ON TRUE
        WHERE me_cp.user_id = $1
        ORDER BY COALESCE(latest.created_at, c.updated_at) DESC;
        `,
        [userId]
    );

    return rows.map((row) => {
        const online = isAuthUserOnline(row.peer_id);
        const hasLatest = Boolean(row.latest_id);
        const unread = Boolean(
            hasLatest &&
                row.latest_sender_id !== userId &&
                (!row.last_read_at ||
                    new Date(row.latest_created_at) > new Date(row.last_read_at))
        );

        return {
            id: row.conversation_id,
            peerId: row.peer_id,
            name: row.peer_name,
            username: `@${row.peer_username}`,
            avatar: row.peer_avatar || "",
            lastMessage: hasLatest
                ? row.latest_body
                : row.cleared_at
                ? "No messages yet"
                : "Start a conversation",
            timestamp: formatListTimestamp(
                row.latest_created_at || row.conversation_updated_at
            ),
            unread,
            unreadAccent: "secondary",
            online,
            lastSeen: online ? undefined : formatLastSeen(row.peer_last_seen_at),
            isTyping: false,
        };
    });
}

export async function getConversationSummaryForUser(conversationId, userId) {
    const list = await listUserConversations(userId);
    return list.find((c) => c.id === conversationId) || null;
}

export async function getOrCreateDirectConversation(userId, targetUserId) {
    if (!isUuid(targetUserId) || userId === targetUserId) {
        return { error: "Invalid target user", status: 400 };
    }

    const { rows: targetRows } = await query(
        "SELECT id FROM users WHERE id = $1 LIMIT 1;",
        [targetUserId]
    );
    if (targetRows.length === 0) {
        return { error: "Target user not found", status: 404 };
    }

    const directKey = [userId, targetUserId].sort().join("::");
    const newId = crypto.randomUUID();

    const { rows: convRows } = await query(
        `
        INSERT INTO conversations (id, direct_key)
        VALUES ($1, $2)
        ON CONFLICT (direct_key)
        DO UPDATE SET updated_at = conversations.updated_at
        RETURNING id;
        `,
        [newId, directKey]
    );

    const conversationId = convRows[0].id;

    await query(
        `
        INSERT INTO conversation_participants (conversation_id, user_id, last_read_at)
        VALUES ($1, $2, NOW()), ($1, $3, NULL)
        ON CONFLICT DO NOTHING;
        `,
        [conversationId, userId, targetUserId]
    );

    const conversation = await getConversationSummaryForUser(
        conversationId,
        userId
    );
    return { conversation };
}

export async function getConversationMessages(conversationId, userId) {
    if (!isUuid(conversationId)) {
        return { error: "Invalid conversation id", status: 400 };
    }

    const { rows: cpRows } = await query(
        `
        SELECT cleared_at
        FROM conversation_participants
        WHERE conversation_id = $1 AND user_id = $2
        LIMIT 1;
        `,
        [conversationId, userId]
    );
    if (cpRows.length === 0) {
        return { error: "Conversation not found", status: 404 };
    }

    const clearedAt = cpRows[0].cleared_at;
    const { rows } = await query(
        `
        SELECT id, conversation_id, sender_id, client_msg_id, body, status, created_at
        FROM messages
        WHERE conversation_id = $1
          AND ($2::timestamptz IS NULL OR created_at > $2::timestamptz)
        ORDER BY created_at ASC
        LIMIT 250;
        `,
        [conversationId, clearedAt]
    );

    return { messages: rows.map((r) => mapMessageRow(r, userId)) };
}

export async function createMessage({
    conversationId,
    senderId,
    text,
    clientMsgId = null,
    recipientOnline = false,
}) {
    if (!isUuid(conversationId)) {
        return { error: "Invalid conversation id", status: 400 };
    }

    const cleanText = typeof text === "string" ? text.trim() : "";
    if (!cleanText) {
        return { error: "Message text is required", status: 400 };
    }
    if (cleanText.length > 4000) {
        return { error: "Message is too long", status: 400 };
    }

    const access = await getConversationPeerIds(conversationId, senderId);
    if (!access) {
        return { error: "Conversation not found", status: 404 };
    }

    const messageId = crypto.randomUUID();
    const initialStatus = recipientOnline ? "delivered" : "sent";
    const cleanClientMsgId =
        typeof clientMsgId === "string" && clientMsgId.trim()
            ? clientMsgId.trim().slice(0, 128)
            : null;

    const { rows } = await query(
        `
        INSERT INTO messages (id, conversation_id, sender_id, client_msg_id, body, status)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *;
        `,
        [messageId, conversationId, senderId, cleanClientMsgId, cleanText, initialStatus]
    );

    await query("UPDATE conversations SET updated_at = NOW() WHERE id = $1;", [
        conversationId,
    ]);
    await query(
        `
        UPDATE conversation_participants
        SET last_read_at = NOW()
        WHERE conversation_id = $1 AND user_id = $2;
        `,
        [conversationId, senderId]
    );

    return {
        row: rows[0],
        peerId: access.peerId,
    };
}

export async function markConversationRead({
    conversationId,
    userId,
    sendReadReceipt = true,
}) {
    if (!isUuid(conversationId)) {
        return { error: "Invalid conversation id", status: 400 };
    }

    const access = await getConversationPeerIds(conversationId, userId);
    if (!access) {
        return { error: "Conversation not found", status: 404 };
    }

    await query(
        `
        UPDATE conversation_participants
        SET last_read_at = NOW()
        WHERE conversation_id = $1 AND user_id = $2;
        `,
        [conversationId, userId]
    );

    let updatedIds = [];
    if (sendReadReceipt !== false) {
        const { rows } = await query(
            `
            UPDATE messages
            SET status = 'read'
            WHERE conversation_id = $1
              AND sender_id <> $2
              AND status <> 'read'
            RETURNING id;
            `,
            [conversationId, userId]
        );
        updatedIds = rows.map((r) => r.id);
    }

    return {
        ok: true,
        peerId: access.peerId,
        updatedIds,
    };
}

export async function clearConversationForUser(conversationId, userId) {
    if (!isUuid(conversationId)) {
        return { error: "Invalid conversation id", status: 400 };
    }

    const { rowCount } = await query(
        `
        UPDATE conversation_participants
        SET cleared_at = NOW(), last_read_at = NOW()
        WHERE conversation_id = $1 AND user_id = $2;
        `,
        [conversationId, userId]
    );

    if (rowCount === 0) {
        return { error: "Conversation not found", status: 404 };
    }
    return { ok: true };
}

export async function updateUserLastSeen(userId) {
    if (!isUuid(userId)) return;
    await query("UPDATE users SET last_seen_at = NOW() WHERE id = $1;", [
        userId,
    ]);
}
