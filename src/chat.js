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

export async function isBlockedBetween(userId, peerId) {
    if (!isUuid(userId) || !isUuid(peerId) || userId === peerId) {
        return { blockedByMe: false, blockedByPeer: false, anyBlocked: false };
    }
    const { rows } = await query(
        `
        SELECT blocker_id, blocked_id
        FROM blocked_users
        WHERE (blocker_id = $1 AND blocked_id = $2)
           OR (blocker_id = $2 AND blocked_id = $1);
        `,
        [userId, peerId]
    );
    const blockedByMe = rows.some((r) => r.blocker_id === userId);
    const blockedByPeer = rows.some((r) => r.blocker_id === peerId);
    return {
        blockedByMe,
        blockedByPeer,
        anyBlocked: blockedByMe || blockedByPeer,
    };
}

export async function listBlockedUsers(userId) {
    const { rows } = await query(
        `
        SELECT u.id, u.name, u.username, u.avatar, b.created_at AS blocked_at
        FROM blocked_users b
        JOIN users u ON u.id = b.blocked_id
        WHERE b.blocker_id = $1
        ORDER BY b.created_at DESC;
        `,
        [userId]
    );
    return rows.map((row) => ({
        id: row.id,
        name: row.name,
        username: `@${row.username}`,
        avatar: row.avatar || "",
        blockedAt: new Date(row.blocked_at).toISOString(),
    }));
}

export async function blockUser(blockerId, targetUserId) {
    if (!isUuid(targetUserId) || blockerId === targetUserId) {
        return { error: "Invalid user to block", status: 400 };
    }
    const { rows: targetRows } = await query(
        "SELECT id FROM users WHERE id = $1 LIMIT 1;",
        [targetUserId]
    );
    if (targetRows.length === 0) {
        return { error: "User not found", status: 404 };
    }

    await query(
        `
        INSERT INTO blocked_users (blocker_id, blocked_id)
        VALUES ($1, $2)
        ON CONFLICT DO NOTHING;
        `,
        [blockerId, targetUserId]
    );
    await query(
        `
        UPDATE connection_requests
        SET status = 'declined', responded_at = NOW()
        WHERE status = 'pending'
          AND ((requester_id = $1 AND recipient_id = $2)
            OR (requester_id = $2 AND recipient_id = $1));
        `,
        [blockerId, targetUserId]
    );
    const { rows: countRows } = await query(
        "SELECT COUNT(*)::int AS count FROM blocked_users WHERE blocker_id = $1;",
        [blockerId]
    );
    return { blocked: true, blockedCount: countRows[0]?.count ?? 0 };
}

export async function unblockUser(blockerId, targetUserId) {
    if (!isUuid(targetUserId) || blockerId === targetUserId) {
        return { error: "Invalid user to unblock", status: 400 };
    }
    await query(
        "DELETE FROM blocked_users WHERE blocker_id = $1 AND blocked_id = $2;",
        [blockerId, targetUserId]
    );
    const { rows: countRows } = await query(
        "SELECT COUNT(*)::int AS count FROM blocked_users WHERE blocker_id = $1;",
        [blockerId]
    );
    return { blocked: false, blockedCount: countRows[0]?.count ?? 0 };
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
            (uc.contact_id IS NOT NULL) AS added,
            cr.id AS pending_request_id,
            cr.requester_id AS pending_requester_id
        FROM users u
        LEFT JOIN user_contacts uc
            ON uc.owner_id = $1 AND uc.contact_id = u.id
        LEFT JOIN connection_requests cr
            ON cr.status = 'pending'
           AND ((cr.requester_id = $1 AND cr.recipient_id = u.id)
             OR (cr.requester_id = u.id AND cr.recipient_id = $1))
        WHERE u.id <> $1
          AND NOT EXISTS (
              SELECT 1
              FROM blocked_users b
              WHERE (b.blocker_id = $1 AND b.blocked_id = u.id)
                 OR (b.blocker_id = u.id AND b.blocked_id = $1)
          )
          AND ($2 = '' OR u.name ILIKE $3 OR u.username ILIKE $3 OR u.bio ILIKE $3)
        ORDER BY
            (cr.requester_id = u.id) DESC,
            (uc.contact_id IS NOT NULL) DESC,
            u.created_at ASC;
        `,
        [currentUserId, q, pattern]
    );

    return rows.map((row) => {
        const added = Boolean(row.added);
        let connectionStatus = "none";
        if (added) {
            connectionStatus = "connected";
        } else if (row.pending_request_id) {
            connectionStatus =
                row.pending_requester_id === currentUserId
                    ? "outgoing_pending"
                    : "incoming_pending";
        }

        return {
            id: row.id,
            name: row.name,
            username: `@${row.username}`,
            bio: row.bio,
            avatar: row.avatar,
            added,
            connectionStatus,
            pendingRequestId: row.pending_request_id || undefined,
            online: isAuthUserOnline(row.id),
        };
    });
}

export async function listPendingConnectionRequests(userId) {
    const { rows } = await query(
        `
        SELECT
            cr.id,
            cr.requester_id,
            cr.recipient_id,
            cr.status,
            cr.created_at,
            peer.id AS peer_id,
            peer.name AS peer_name,
            peer.username AS peer_username,
            peer.bio AS peer_bio,
            peer.avatar AS peer_avatar
        FROM connection_requests cr
        JOIN users peer
            ON peer.id = CASE
                WHEN cr.requester_id = $1 THEN cr.recipient_id
                ELSE cr.requester_id
            END
        WHERE cr.status = 'pending'
          AND (cr.requester_id = $1 OR cr.recipient_id = $1)
        ORDER BY cr.created_at DESC;
        `,
        [userId]
    );

    const incoming = [];
    const outgoing = [];
    for (const row of rows) {
        const item = {
            id: row.id,
            requesterId: row.requester_id,
            recipientId: row.recipient_id,
            status: row.status,
            createdAt: new Date(row.created_at).toISOString(),
            peer: {
                id: row.peer_id,
                name: row.peer_name,
                username: `@${row.peer_username}`,
                bio: row.peer_bio,
                avatar: row.peer_avatar || "",
                online: isAuthUserOnline(row.peer_id),
            },
        };
        if (row.recipient_id === userId) {
            incoming.push(item);
        } else {
            outgoing.push(item);
        }
    }
    return { incoming, outgoing };
}

export async function sendConnectionRequest(requesterId, targetOrOptions) {
    let targetUserId =
        typeof targetOrOptions === "string"
            ? targetOrOptions
            : targetOrOptions?.targetUserId;
    const rawUsername =
        typeof targetOrOptions === "object" && targetOrOptions !== null
            ? targetOrOptions.username
            : undefined;

    if (!targetUserId && typeof rawUsername === "string") {
        const cleanHandle = rawUsername
            .trim()
            .replace(/^@+/, "")
            .toLowerCase()
            .replace(/[^a-z0-9._]/g, "");
        if (cleanHandle.length < 3) {
            return { error: "Enter a valid @username", status: 400 };
        }
        const { rows: userRows } = await query(
            "SELECT id FROM users WHERE username = $1 LIMIT 1;",
            [cleanHandle]
        );
        if (userRows.length === 0) {
            return { error: `No user found with @${cleanHandle}`, status: 404 };
        }
        targetUserId = userRows[0].id;
    }

    if (!isUuid(targetUserId) || requesterId === targetUserId) {
        return {
            error:
                requesterId === targetUserId
                    ? "You cannot connect with yourself"
                    : "Invalid target user",
            status: 400,
        };
    }

    const { rows: targetRows } = await query(
        "SELECT id, name, username, bio, avatar FROM users WHERE id = $1 LIMIT 1;",
        [targetUserId]
    );
    if (targetRows.length === 0) {
        return { error: "User not found", status: 404 };
    }

    const blockStatus = await isBlockedBetween(requesterId, targetUserId);
    if (blockStatus.anyBlocked) {
        return {
            error: blockStatus.blockedByMe
                ? "Unblock this user before sending a connection request"
                : "Cannot connect with this user",
            status: 403,
        };
    }

    const { rows: contactRows } = await query(
        "SELECT 1 FROM user_contacts WHERE owner_id = $1 AND contact_id = $2 LIMIT 1;",
        [requesterId, targetUserId]
    );
    if (contactRows.length > 0) {
        return { status: "connected", alreadyConnected: true };
    }

    const { rows: existingPending } = await query(
        `
        SELECT id, requester_id, recipient_id, created_at
        FROM connection_requests
        WHERE status = 'pending'
          AND ((requester_id = $1 AND recipient_id = $2)
            OR (requester_id = $2 AND recipient_id = $1))
        LIMIT 1;
        `,
        [requesterId, targetUserId]
    );

    if (existingPending.length > 0) {
        const existing = existingPending[0];
        if (existing.recipient_id === requesterId) {
            return respondToConnectionRequest(existing.id, requesterId, "accept");
        }
        return {
            status: "outgoing_pending",
            request: {
                id: existing.id,
                requesterId: existing.requester_id,
                recipientId: existing.recipient_id,
                createdAt: new Date(existing.created_at).toISOString(),
            },
        };
    }

    const requestId = crypto.randomUUID();
    const { rows: inserted } = await query(
        `
        INSERT INTO connection_requests (id, requester_id, recipient_id, status)
        VALUES ($1, $2, $3, 'pending')
        RETURNING id, requester_id, recipient_id, status, created_at;
        `,
        [requestId, requesterId, targetUserId]
    );

    const row = inserted[0];
    return {
        status: "outgoing_pending",
        created: true,
        request: {
            id: row.id,
            requesterId: row.requester_id,
            recipientId: row.recipient_id,
            status: row.status,
            createdAt: new Date(row.created_at).toISOString(),
        },
    };
}

export async function respondToConnectionRequest(requestId, userId, action) {
    if (!isUuid(requestId)) {
        return { error: "Invalid connection request id", status: 400 };
    }
    if (action !== "accept" && action !== "decline") {
        return { error: "Action must be 'accept' or 'decline'", status: 400 };
    }

    const nextStatus = action === "accept" ? "accepted" : "declined";
    const { rows } = await query(
        `
        UPDATE connection_requests
        SET status = $3, responded_at = NOW()
        WHERE id = $1 AND recipient_id = $2 AND status = 'pending'
        RETURNING id, requester_id, recipient_id, status, responded_at;
        `,
        [requestId, userId, nextStatus]
    );

    if (rows.length === 0) {
        return { error: "Connection request not found", status: 404 };
    }

    const row = rows[0];
    let conversation = null;
    if (action === "accept") {
        await query(
            `
            INSERT INTO user_contacts (owner_id, contact_id)
            VALUES ($1, $2), ($2, $1)
            ON CONFLICT DO NOTHING;
            `,
            [row.requester_id, row.recipient_id]
        );
        const directRes = await getOrCreateDirectConversation(
            userId,
            row.requester_id
        );
        conversation = directRes.conversation || null;
    }

    return {
        status: action === "accept" ? "connected" : "declined",
        requestId: row.id,
        requesterId: row.requester_id,
        recipientId: row.recipient_id,
        conversation,
    };
}

export async function cancelConnectionRequest(requestId, userId) {
    if (!isUuid(requestId)) {
        return { error: "Invalid connection request id", status: 400 };
    }

    const { rows } = await query(
        `
        UPDATE connection_requests
        SET status = 'declined', responded_at = NOW()
        WHERE id = $1 AND requester_id = $2 AND status = 'pending'
        RETURNING id, requester_id, recipient_id;
        `,
        [requestId, userId]
    );

    if (rows.length === 0) {
        return { error: "Pending connection request not found", status: 404 };
    }

    return {
        status: "cancelled",
        requestId: rows[0].id,
        requesterId: rows[0].requester_id,
        recipientId: rows[0].recipient_id,
    };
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
            latest.created_at AS latest_created_at,
            EXISTS (
                SELECT 1 FROM blocked_users b
                WHERE b.blocker_id = $1 AND b.blocked_id = peer.id
            ) AS is_blocked_by_me,
            EXISTS (
                SELECT 1 FROM blocked_users b
                WHERE b.blocker_id = peer.id AND b.blocked_id = $1
            ) AS is_blocked_by_peer,
            COALESCE((
                SELECT COUNT(*)::int
                FROM messages m2
                WHERE m2.conversation_id = c.id
                  AND m2.sender_id <> $1
                  AND (me_cp.cleared_at IS NULL OR m2.created_at > me_cp.cleared_at)
                  AND (me_cp.last_read_at IS NULL OR m2.created_at > me_cp.last_read_at)
            ), 0) AS unread_count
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
        const unreadCount = Number(row.unread_count ?? 0);
        const unread = unreadCount > 0;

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
            unreadCount,
            unreadAccent: "secondary",
            online,
            lastSeen: online ? undefined : formatLastSeen(row.peer_last_seen_at),
            isTyping: false,
            isBlockedByMe: Boolean(row.is_blocked_by_me),
            isBlockedByPeer: Boolean(row.is_blocked_by_peer),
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

    const blockStatus = await isBlockedBetween(userId, targetUserId);
    if (blockStatus.anyBlocked) {
        return {
            error: blockStatus.blockedByMe
                ? "Unblock this user before starting a conversation"
                : "Conversation unavailable",
            status: 403,
        };
    }

    const directKey = [userId, targetUserId].sort().join("::");
    const { rows: existingConvRows } = await query(
        "SELECT id FROM conversations WHERE direct_key = $1 LIMIT 1;",
        [directKey]
    );

    if (existingConvRows.length === 0) {
        const { rows: contactRows } = await query(
            "SELECT 1 FROM user_contacts WHERE owner_id = $1 AND contact_id = $2 LIMIT 1;",
            [userId, targetUserId]
        );
        if (contactRows.length === 0) {
            return {
                error: "Connect with this user before starting a conversation",
                status: 403,
            };
        }
    }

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

export async function markIncomingDeliveredForUser(
    userId,
    conversationId = null
) {
    if (!isUuid(userId)) return [];
    if (conversationId && !isUuid(conversationId)) return [];

    const { rows } = await query(
        `
        UPDATE messages m
        SET status = 'delivered'
        FROM conversation_participants cp
        WHERE cp.conversation_id = m.conversation_id
          AND cp.user_id = $1
          AND ($2::uuid IS NULL OR m.conversation_id = $2::uuid)
          AND m.sender_id <> $1
          AND m.status = 'sent'
        RETURNING m.id, m.conversation_id, m.sender_id;
        `,
        [userId, conversationId]
    );

    const grouped = new Map();
    for (const row of rows) {
        const key = `${row.conversation_id}::${row.sender_id}`;
        let entry = grouped.get(key);
        if (!entry) {
            entry = {
                conversationId: row.conversation_id,
                senderId: row.sender_id,
                messageIds: [],
            };
            grouped.set(key, entry);
        }
        entry.messageIds.push(row.id);
    }
    return Array.from(grouped.values());
}

export async function getConversationMessages(
    conversationId,
    userId,
    { before = null, limit = 30 } = {}
) {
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

    const deliveredUpdates = await markIncomingDeliveredForUser(
        userId,
        conversationId
    );

    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
    const clearedAt = cpRows[0].cleared_at;

    let cursorCreatedAt = null;
    let cursorId = null;
    if (before && isUuid(before)) {
        const { rows: cursorRows } = await query(
            `
            SELECT id, created_at
            FROM messages
            WHERE id = $1 AND conversation_id = $2
            LIMIT 1;
            `,
            [before, conversationId]
        );
        if (cursorRows.length > 0) {
            cursorCreatedAt = cursorRows[0].created_at;
            cursorId = cursorRows[0].id;
        }
    } else if (typeof before === "string" && before.trim()) {
        const parsed = new Date(before);
        if (!Number.isNaN(parsed.getTime())) {
            cursorCreatedAt = parsed;
        }
    }

    const { rows } = await query(
        `
        SELECT id, conversation_id, sender_id, client_msg_id, body, status, created_at
        FROM messages
        WHERE conversation_id = $1
          AND ($2::timestamptz IS NULL OR created_at > $2::timestamptz)
          AND (
              $3::timestamptz IS NULL
              OR created_at < $3::timestamptz
              OR ($4::uuid IS NOT NULL AND created_at = $3::timestamptz AND id < $4::uuid)
          )
        ORDER BY created_at DESC, id DESC
        LIMIT $5;
        `,
        [conversationId, clearedAt, cursorCreatedAt, cursorId, safeLimit + 1]
    );

    const hasMore = rows.length > safeLimit;
    const pageRows = (hasMore ? rows.slice(0, safeLimit) : rows).reverse();
    const messages = pageRows.map((r) => mapMessageRow(r, userId));
    const nextCursor = hasMore && messages.length > 0 ? messages[0].id : null;

    return { messages, hasMore, nextCursor, deliveredUpdates };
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

    const blockStatus = await isBlockedBetween(senderId, access.peerId);
    if (blockStatus.anyBlocked) {
        return {
            error: blockStatus.blockedByMe
                ? "You blocked this user. Unblock them to send messages."
                : "Message could not be delivered because this user is unavailable.",
            status: 403,
        };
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
        ON CONFLICT (conversation_id, sender_id, client_msg_id)
        WHERE client_msg_id IS NOT NULL
        DO NOTHING
        RETURNING *;
        `,
        [messageId, conversationId, senderId, cleanClientMsgId, cleanText, initialStatus]
    );

    if (rows.length === 0 && cleanClientMsgId) {
        const { rows: existingRows } = await query(
            `
            SELECT *
            FROM messages
            WHERE conversation_id = $1 AND sender_id = $2 AND client_msg_id = $3
            LIMIT 1;
            `,
            [conversationId, senderId, cleanClientMsgId]
        );
        if (existingRows.length > 0) {
            return {
                row: existingRows[0],
                peerId: access.peerId,
                deduplicated: true,
            };
        }
    }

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
        deduplicated: false,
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
