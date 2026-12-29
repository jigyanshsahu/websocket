import crypto from "crypto";
import { prisma } from "../db.js";
import { isAuthUserOnline } from "../ws/presence.js";

const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const EDIT_WINDOW_MS = 15 * 60 * 1000;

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

function aggregateReactions(reactionRows = [], viewerUserId = null) {
    const byEmoji = new Map();
    for (const r of reactionRows) {
        let entry = byEmoji.get(r.emoji);
        if (!entry) {
            entry = { emoji: r.emoji, count: 0, reactedByMe: false, userIds: [] };
            byEmoji.set(r.emoji, entry);
        }
        entry.count += 1;
        entry.userIds.push(r.userId);
        if (viewerUserId && r.userId === viewerUserId) {
            entry.reactedByMe = true;
        }
    }
    return Array.from(byEmoji.values());
}

function mapReplyPreview(replyRow, viewerUserId) {
    if (!replyRow) return undefined;
    const deleted = Boolean(replyRow.deletedAt);
    return {
        id: replyRow.id,
        senderId: replyRow.senderId,
        isOwn: replyRow.senderId === viewerUserId,
        text: deleted ? "Message deleted" : replyRow.body || "",
        ciphertext: deleted ? undefined : replyRow.ciphertext || undefined,
        nonce: deleted ? undefined : replyRow.nonce || undefined,
        senderDeviceId: deleted
            ? undefined
            : replyRow.senderDeviceId || undefined,
        keyEnvelopes: deleted ? undefined : replyRow.keyEnvelopes || undefined,
        deletedAt: replyRow.deletedAt
            ? new Date(replyRow.deletedAt).toISOString()
            : undefined,
    };
}

export function mapMessageRow(row, viewerUserId) {
    const conversationId = row.conversationId ?? row.conversation_id;
    const senderId = row.senderId ?? row.sender_id;
    const clientMsgId = row.clientMsgId ?? row.client_msg_id;
    const createdAt = row.createdAt ?? row.created_at;
    const deleted = Boolean(row.deletedAt);
    const senderUser = row.sender || null;

    return {
        id: row.id,
        conversationId,
        senderId,
        senderName: senderUser?.name || undefined,
        senderUsername: senderUser?.username
            ? `@${senderUser.username}`
            : undefined,
        senderAvatar: senderUser?.avatar || undefined,
        messageType: row.messageType || "chat",
        clientMsgId: clientMsgId || undefined,
        text: deleted ? "Message deleted" : row.body || "",
        ciphertext: deleted ? undefined : row.ciphertext || undefined,
        nonce: deleted ? undefined : row.nonce || undefined,
        senderDeviceId: deleted ? undefined : row.senderDeviceId || undefined,
        keyEnvelopes: deleted ? undefined : row.keyEnvelopes || undefined,
        senderKeyId: deleted ? undefined : row.senderKeyId ?? undefined,
        senderChainIter: deleted ? undefined : row.senderChainIter ?? undefined,
        senderSignature: deleted ? undefined : row.senderSignature || undefined,
        replyToId: row.replyToId || undefined,
        replyTo: row.replyTo
            ? mapReplyPreview(row.replyTo, viewerUserId)
            : undefined,
        attachmentMeta: deleted ? undefined : row.attachmentMeta || undefined,
        reactions: aggregateReactions(row.reactions || [], viewerUserId),
        timestamp: formatTime(createdAt),
        createdAt: new Date(createdAt).toISOString(),
        editedAt: row.editedAt
            ? new Date(row.editedAt).toISOString()
            : undefined,
        deletedAt: row.deletedAt
            ? new Date(row.deletedAt).toISOString()
            : undefined,
        isOwn: senderId === viewerUserId,
        status: row.status || "sent",
    };
}

export const MESSAGE_INCLUDE = {
    sender: {
        select: { id: true, name: true, username: true, avatar: true },
    },
    reactions: {
        select: { userId: true, emoji: true },
        orderBy: { createdAt: "asc" },
    },
    replyTo: {
        select: {
            id: true,
            senderId: true,
            body: true,
            ciphertext: true,
            nonce: true,
            senderDeviceId: true,
            keyEnvelopes: true,
            deletedAt: true,
        },
    },
};

export async function isBlockedBetween(userId, peerId) {
    if (!isUuid(userId) || !isUuid(peerId) || userId === peerId) {
        return { blockedByMe: false, blockedByPeer: false, anyBlocked: false };
    }
    const rows = await prisma.blockedUser.findMany({
        where: {
            OR: [
                { blockerId: userId, blockedId: peerId },
                { blockerId: peerId, blockedId: userId },
            ],
        },
        select: { blockerId: true },
    });
    const blockedByMe = rows.some((r) => r.blockerId === userId);
    const blockedByPeer = rows.some((r) => r.blockerId === peerId);
    return {
        blockedByMe,
        blockedByPeer,
        anyBlocked: blockedByMe || blockedByPeer,
    };
}

export async function listBlockedUsers(userId) {
    const rows = await prisma.blockedUser.findMany({
        where: { blockerId: userId },
        include: {
            blocked: {
                select: { id: true, name: true, username: true, avatar: true },
            },
        },
        orderBy: { createdAt: "desc" },
    });
    return rows.map((row) => ({
        id: row.blocked.id,
        name: row.blocked.name,
        username: `@${row.blocked.username}`,
        avatar: row.blocked.avatar || "",
        blockedAt: new Date(row.createdAt).toISOString(),
    }));
}

export async function blockUser(blockerId, targetUserId) {
    if (!isUuid(targetUserId) || blockerId === targetUserId) {
        return { error: "Invalid user to block", status: 400 };
    }
    const target = await prisma.user.findUnique({
        where: { id: targetUserId },
        select: { id: true },
    });
    if (!target) {
        return { error: "User not found", status: 404 };
    }

    const blockedCount = await prisma.$transaction(async (tx) => {
        await tx.blockedUser.upsert({
            where: {
                blockerId_blockedId: { blockerId, blockedId: targetUserId },
            },
            create: { blockerId, blockedId: targetUserId },
            update: {},
        });
        await tx.connectionRequest.updateMany({
            where: {
                status: "pending",
                OR: [
                    { requesterId: blockerId, recipientId: targetUserId },
                    { requesterId: targetUserId, recipientId: blockerId },
                ],
            },
            data: { status: "declined", respondedAt: new Date() },
        });
        return tx.blockedUser.count({ where: { blockerId } });
    });

    return { blocked: true, blockedCount };
}

export async function unblockUser(blockerId, targetUserId) {
    if (!isUuid(targetUserId) || blockerId === targetUserId) {
        return { error: "Invalid user to unblock", status: 400 };
    }
    await prisma.blockedUser.deleteMany({
        where: { blockerId, blockedId: targetUserId },
    });
    const blockedCount = await prisma.blockedUser.count({
        where: { blockerId },
    });
    return { blocked: false, blockedCount };
}

export async function getDiscoverUsers(currentUserId, searchQuery = "") {
    const q = String(searchQuery || "").trim();
    const rows = await prisma.user.findMany({
        where: {
            id: { not: currentUserId },
            blockedMe: { none: { blockerId: currentUserId } },
            blockedByMe: { none: { blockedId: currentUserId } },
            ...(q
                ? {
                      OR: [
                          { name: { contains: q, mode: "insensitive" } },
                          { username: { contains: q, mode: "insensitive" } },
                          { bio: { contains: q, mode: "insensitive" } },
                      ],
                  }
                : {}),
        },
        include: {
            contactOf: {
                where: { ownerId: currentUserId },
                select: { contactId: true },
            },
            sentRequests: {
                where: { recipientId: currentUserId, status: "pending" },
                select: { id: true, requesterId: true },
            },
            receivedRequests: {
                where: { requesterId: currentUserId, status: "pending" },
                select: { id: true, requesterId: true },
            },
        },
        orderBy: { createdAt: "asc" },
    });

    const mapped = rows.map((row) => {
        const added = row.contactOf.length > 0;
        const pendingReq = row.sentRequests[0] || row.receivedRequests[0] || null;
        let connectionStatus = "none";
        if (added) {
            connectionStatus = "connected";
        } else if (pendingReq) {
            connectionStatus =
                pendingReq.requesterId === currentUserId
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
            pendingRequestId: pendingReq?.id || undefined,
            online: isAuthUserOnline(row.id),
            _sortIncoming: connectionStatus === "incoming_pending" ? 1 : 0,
            _sortAdded: added ? 1 : 0,
            _createdAt: row.createdAt.getTime(),
        };
    });

    mapped.sort((a, b) => {
        if (a._sortIncoming !== b._sortIncoming) {
            return b._sortIncoming - a._sortIncoming;
        }
        if (a._sortAdded !== b._sortAdded) {
            return b._sortAdded - a._sortAdded;
        }
        return a._createdAt - b._createdAt;
    });

    return mapped.map(
        ({ _sortIncoming, _sortAdded, _createdAt, ...contact }) => contact
    );
}

export async function listPendingConnectionRequests(userId) {
    const rows = await prisma.connectionRequest.findMany({
        where: {
            status: "pending",
            OR: [{ requesterId: userId }, { recipientId: userId }],
        },
        include: {
            requester: {
                select: {
                    id: true,
                    name: true,
                    username: true,
                    bio: true,
                    avatar: true,
                },
            },
            recipient: {
                select: {
                    id: true,
                    name: true,
                    username: true,
                    bio: true,
                    avatar: true,
                },
            },
        },
        orderBy: { createdAt: "desc" },
    });

    const incoming = [];
    const outgoing = [];
    for (const row of rows) {
        const peer = row.requesterId === userId ? row.recipient : row.requester;
        const item = {
            id: row.id,
            requesterId: row.requesterId,
            recipientId: row.recipientId,
            status: row.status,
            createdAt: new Date(row.createdAt).toISOString(),
            peer: {
                id: peer.id,
                name: peer.name,
                username: `@${peer.username}`,
                bio: peer.bio,
                avatar: peer.avatar || "",
                online: isAuthUserOnline(peer.id),
            },
        };
        if (row.recipientId === userId) {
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
        const userByHandle = await prisma.user.findUnique({
            where: { username: cleanHandle },
            select: { id: true },
        });
        if (!userByHandle) {
            return { error: `No user found with @${cleanHandle}`, status: 404 };
        }
        targetUserId = userByHandle.id;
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

    const target = await prisma.user.findUnique({
        where: { id: targetUserId },
        select: { id: true, name: true, username: true, bio: true, avatar: true },
    });
    if (!target) {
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

    const existingContact = await prisma.userContact.findUnique({
        where: {
            ownerId_contactId: { ownerId: requesterId, contactId: targetUserId },
        },
        select: { ownerId: true },
    });
    if (existingContact) {
        return { status: "connected", alreadyConnected: true };
    }

    const existingPending = await prisma.connectionRequest.findFirst({
        where: {
            status: "pending",
            OR: [
                { requesterId, recipientId: targetUserId },
                { requesterId: targetUserId, recipientId: requesterId },
            ],
        },
    });

    if (existingPending) {
        if (existingPending.recipientId === requesterId) {
            return respondToConnectionRequest(
                existingPending.id,
                requesterId,
                "accept"
            );
        }
        return {
            status: "outgoing_pending",
            request: {
                id: existingPending.id,
                requesterId: existingPending.requesterId,
                recipientId: existingPending.recipientId,
                createdAt: new Date(existingPending.createdAt).toISOString(),
            },
        };
    }

    const row = await prisma.connectionRequest.create({
        data: {
            id: crypto.randomUUID(),
            requesterId,
            recipientId: targetUserId,
            status: "pending",
        },
    });

    return {
        status: "outgoing_pending",
        created: true,
        request: {
            id: row.id,
            requesterId: row.requesterId,
            recipientId: row.recipientId,
            status: row.status,
            createdAt: new Date(row.createdAt).toISOString(),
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
    const row = await prisma.$transaction(async (tx) => {
        const updated = await tx.connectionRequest.updateMany({
            where: { id: requestId, recipientId: userId, status: "pending" },
            data: { status: nextStatus, respondedAt: new Date() },
        });
        if (updated.count === 0) return null;

        const reqRow = await tx.connectionRequest.findUnique({
            where: { id: requestId },
        });
        if (!reqRow) return null;

        if (action === "accept") {
            await tx.userContact.createMany({
                data: [
                    {
                        ownerId: reqRow.requesterId,
                        contactId: reqRow.recipientId,
                    },
                    {
                        ownerId: reqRow.recipientId,
                        contactId: reqRow.requesterId,
                    },
                ],
                skipDuplicates: true,
            });
        }
        return reqRow;
    });

    if (!row) {
        return { error: "Connection request not found", status: 404 };
    }

    let conversation = null;
    if (action === "accept") {
        const directRes = await getOrCreateDirectConversation(
            userId,
            row.requesterId
        );
        conversation = directRes.conversation || null;
    }

    return {
        status: action === "accept" ? "connected" : "declined",
        requestId: row.id,
        requesterId: row.requesterId,
        recipientId: row.recipientId,
        conversation,
    };
}

export async function cancelConnectionRequest(requestId, userId) {
    if (!isUuid(requestId)) {
        return { error: "Invalid connection request id", status: 400 };
    }

    const existing = await prisma.connectionRequest.findFirst({
        where: { id: requestId, requesterId: userId, status: "pending" },
    });
    if (!existing) {
        return { error: "Pending connection request not found", status: 404 };
    }

    const updated = await prisma.connectionRequest.updateMany({
        where: { id: requestId, requesterId: userId, status: "pending" },
        data: { status: "declined", respondedAt: new Date() },
    });
    if (updated.count === 0) {
        return { error: "Pending connection request not found", status: 404 };
    }

    return {
        status: "cancelled",
        requestId: existing.id,
        requesterId: existing.requesterId,
        recipientId: existing.recipientId,
    };
}

export async function getConversationPeerIds(conversationId, userId) {
    if (!isUuid(conversationId)) return null;
    const conv = await prisma.conversation.findUnique({
        where: { id: conversationId },
        select: {
            isGroup: true,
            title: true,
            senderKeyEpoch: true,
            participants: { select: { userId: true, role: true } },
        },
    });
    if (!conv) return null;
    const participantIds = conv.participants.map((r) => r.userId);
    if (!participantIds.includes(userId)) return null;
    const otherParticipantIds = participantIds.filter((id) => id !== userId);
    const peerId = conv.isGroup ? null : otherParticipantIds[0] || null;
    return {
        isGroup: Boolean(conv.isGroup),
        title: conv.title || "",
        senderKeyEpoch: conv.senderKeyEpoch || 1,
        participantIds,
        otherParticipantIds,
        peerId,
    };
}

export async function listUserConversations(userId) {
    const myParticipations = await prisma.conversationParticipant.findMany({
        where: { userId },
        include: {
            conversation: {
                include: {
                    participants: {
                        include: {
                            user: {
                                select: {
                                    id: true,
                                    name: true,
                                    username: true,
                                    avatar: true,
                                    lastSeenAt: true,
                                },
                            },
                        },
                        orderBy: { joinedAt: "asc" },
                    },
                },
            },
        },
    });

    if (myParticipations.length === 0) return [];

    const blockRows = await prisma.blockedUser.findMany({
        where: {
            OR: [{ blockerId: userId }, { blockedId: userId }],
        },
        select: { blockerId: true, blockedId: true },
    });
    const blockedByMeSet = new Set(
        blockRows.filter((b) => b.blockerId === userId).map((b) => b.blockedId)
    );
    const blockedByPeerSet = new Set(
        blockRows.filter((b) => b.blockedId === userId).map((b) => b.blockerId)
    );

    const summaries = await Promise.all(
        myParticipations.map(async (meCp) => {
            const conv = meCp.conversation;
            const otherParticipants = conv.participants.filter(
                (p) => p.userId !== userId
            );
            const peerCp = otherParticipants[0];
            if (!conv.isGroup && !peerCp) return null;

            const latest = await prisma.message.findFirst({
                where: {
                    conversationId: meCp.conversationId,
                    ...(meCp.clearedAt
                        ? { createdAt: { gt: meCp.clearedAt } }
                        : {}),
                },
                orderBy: [{ createdAt: "desc" }, { id: "desc" }],
                select: {
                    id: true,
                    senderId: true,
                    messageType: true,
                    body: true,
                    ciphertext: true,
                    nonce: true,
                    senderDeviceId: true,
                    keyEnvelopes: true,
                    senderKeyId: true,
                    senderChainIter: true,
                    senderSignature: true,
                    deletedAt: true,
                    createdAt: true,
                },
            });

            let unreadThreshold = meCp.lastReadAt;
            if (
                meCp.clearedAt &&
                (!unreadThreshold || meCp.clearedAt > unreadThreshold)
            ) {
                unreadThreshold = meCp.clearedAt;
            }

            const unreadCount = await prisma.message.count({
                where: {
                    conversationId: meCp.conversationId,
                    senderId: { not: userId },
                    ...(unreadThreshold
                        ? { createdAt: { gt: unreadThreshold } }
                        : {}),
                },
            });

            const sortDate = latest ? latest.createdAt : conv.updatedAt;

            let lastMessage = meCp.clearedAt
                ? "No messages yet"
                : conv.isGroup
                ? "Group chat created"
                : "Start a conversation";
            let latestEnvelope = undefined;
            if (latest) {
                if (latest.deletedAt) {
                    lastMessage = "Message deleted";
                } else if (latest.ciphertext) {
                    lastMessage = "Encrypted message";
                    latestEnvelope = {
                        id: latest.id,
                        senderId: latest.senderId,
                        ciphertext: latest.ciphertext,
                        nonce: latest.nonce,
                        senderDeviceId: latest.senderDeviceId,
                        keyEnvelopes: latest.keyEnvelopes,
                        senderKeyId: latest.senderKeyId ?? undefined,
                        senderChainIter: latest.senderChainIter ?? undefined,
                        senderSignature: latest.senderSignature || undefined,
                        isGroup: Boolean(conv.isGroup),
                    };
                } else {
                    lastMessage = latest.body;
                }
            }

            if (conv.isGroup) {
                const members = conv.participants.map((p) => {
                    const mOnline =
                        p.userId === userId || isAuthUserOnline(p.userId);
                    return {
                        id: p.userId,
                        name: p.user.name,
                        username: `@${p.user.username}`,
                        avatar: p.user.avatar || "",
                        role: p.role === "admin" ? "admin" : "member",
                        online: mOnline,
                    };
                });
                const onlineCount = members.filter((m) => m.online).length;
                return {
                    _sortMs: sortDate.getTime(),
                    id: meCp.conversationId,
                    isGroup: true,
                    name: conv.title || "Group Crew",
                    username: `${members.length} ${
                        members.length === 1 ? "member" : "members"
                    }`,
                    description: conv.description || "",
                    avatar: conv.avatar || "",
                    memberCount: members.length,
                    onlineCount,
                    myRole: meCp.role === "admin" ? "admin" : "member",
                    senderKeyEpoch: conv.senderKeyEpoch || 1,
                    members,
                    lastMessage,
                    latestEnvelope,
                    timestamp: formatListTimestamp(sortDate),
                    unread: unreadCount > 0,
                    unreadCount,
                    unreadAccent: "secondary",
                    online: onlineCount > 1,
                    lastSeen: `${onlineCount} online`,
                    isTyping: false,
                    isBlockedByMe: false,
                    isBlockedByPeer: false,
                };
            }

            const peer = peerCp.user;
            const online = isAuthUserOnline(peer.id);

            return {
                _sortMs: sortDate.getTime(),
                id: meCp.conversationId,
                isGroup: false,
                peerId: peer.id,
                name: peer.name,
                username: `@${peer.username}`,
                avatar: peer.avatar || "",
                lastMessage,
                latestEnvelope,
                timestamp: formatListTimestamp(sortDate),
                unread: unreadCount > 0,
                unreadCount,
                unreadAccent: "secondary",
                online,
                lastSeen: online ? undefined : formatLastSeen(peer.lastSeenAt),
                isTyping: false,
                isBlockedByMe: blockedByMeSet.has(peer.id),
                isBlockedByPeer: blockedByPeerSet.has(peer.id),
            };
        })
    );

    return summaries
        .filter(Boolean)
        .sort((a, b) => b._sortMs - a._sortMs)
        .map(({ _sortMs, ...conv }) => conv);
}

export async function getConversationSummaryForUser(conversationId, userId) {
    const list = await listUserConversations(userId);
    return list.find((c) => c.id === conversationId) || null;
}

export async function getOrCreateDirectConversation(userId, targetUserId) {
    if (!isUuid(targetUserId) || userId === targetUserId) {
        return { error: "Invalid target user", status: 400 };
    }

    const target = await prisma.user.findUnique({
        where: { id: targetUserId },
        select: { id: true },
    });
    if (!target) {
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
    const existingConv = await prisma.conversation.findUnique({
        where: { directKey },
        select: { id: true },
    });

    if (!existingConv) {
        const [myContact, theirContact] = await Promise.all([
            prisma.userContact.findUnique({
                where: {
                    ownerId_contactId: {
                        ownerId: userId,
                        contactId: targetUserId,
                    },
                },
                select: { ownerId: true },
            }),
            prisma.userContact.findUnique({
                where: {
                    ownerId_contactId: {
                        ownerId: targetUserId,
                        contactId: userId,
                    },
                },
                select: { ownerId: true },
            }),
        ]);
        if (!myContact || !theirContact) {
            return {
                error: "Connect with this user before starting a conversation",
                status: 403,
            };
        }
    }

    const conv = await prisma.$transaction(async (tx) => {
        const record = await tx.conversation.upsert({
            where: { directKey },
            create: { id: crypto.randomUUID(), directKey },
            update: {},
            select: { id: true },
        });

        await tx.conversationParticipant.createMany({
            data: [
                {
                    conversationId: record.id,
                    userId,
                    lastReadAt: new Date(),
                },
                {
                    conversationId: record.id,
                    userId: targetUserId,
                    lastReadAt: null,
                },
            ],
            skipDuplicates: true,
        });

        return record;
    });

    const conversation = await getConversationSummaryForUser(conv.id, userId);
    return { conversation };
}

export async function markIncomingDeliveredForUser(
    userId,
    conversationId = null
) {
    if (!isUuid(userId)) return [];
    if (conversationId && !isUuid(conversationId)) return [];

    const pending = await prisma.message.findMany({
        where: {
            ...(conversationId ? { conversationId } : {}),
            senderId: { not: userId },
            status: "sent",
            conversation: {
                participants: {
                    some: { userId },
                },
            },
        },
        select: {
            id: true,
            conversationId: true,
            senderId: true,
        },
    });

    if (pending.length === 0) return [];

    await prisma.message.updateMany({
        where: {
            id: { in: pending.map((m) => m.id) },
            status: "sent",
        },
        data: { status: "delivered" },
    });

    const grouped = new Map();
    for (const row of pending) {
        const key = `${row.conversationId}::${row.senderId}`;
        let entry = grouped.get(key);
        if (!entry) {
            entry = {
                conversationId: row.conversationId,
                senderId: row.senderId,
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

    const cp = await prisma.conversationParticipant.findUnique({
        where: {
            conversationId_userId: { conversationId, userId },
        },
        select: { clearedAt: true },
    });
    if (!cp) {
        return { error: "Conversation not found", status: 404 };
    }

    const deliveredUpdates = await markIncomingDeliveredForUser(
        userId,
        conversationId
    );

    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
    const clearedAt = cp.clearedAt;

    let cursorCreatedAt = null;
    let cursorId = null;
    if (before && isUuid(before)) {
        const cursorRow = await prisma.message.findFirst({
            where: { id: before, conversationId },
            select: { id: true, createdAt: true },
        });
        if (cursorRow) {
            cursorCreatedAt = cursorRow.createdAt;
            cursorId = cursorRow.id;
        }
    } else if (typeof before === "string" && before.trim()) {
        const parsed = new Date(before);
        if (!Number.isNaN(parsed.getTime())) {
            cursorCreatedAt = parsed;
        }
    }

    const andConditions = [];
    if (clearedAt) {
        andConditions.push({ createdAt: { gt: clearedAt } });
    }
    if (cursorCreatedAt) {
        if (cursorId) {
            andConditions.push({
                OR: [
                    { createdAt: { lt: cursorCreatedAt } },
                    {
                        AND: [
                            { createdAt: cursorCreatedAt },
                            { id: { lt: cursorId } },
                        ],
                    },
                ],
            });
        } else {
            andConditions.push({ createdAt: { lt: cursorCreatedAt } });
        }
    }

    const rows = await prisma.message.findMany({
        where: {
            conversationId,
            ...(andConditions.length > 0 ? { AND: andConditions } : {}),
        },
        include: MESSAGE_INCLUDE,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: safeLimit + 1,
    });

    const hasMore = rows.length > safeLimit;
    const pageRows = (hasMore ? rows.slice(0, safeLimit) : rows).reverse();
    const mapped = pageRows.map((r) => mapMessageRow(r, userId));
    const nextCursor = hasMore && mapped.length > 0 ? mapped[0].id : null;

    return { messages: mapped, hasMore, nextCursor, deliveredUpdates };
}

function validateEnvelopeInput({
    text,
    ciphertext,
    nonce,
    senderDeviceId,
    keyEnvelopes,
    senderKeyId,
    senderChainIter,
    senderSignature,
    attachmentMeta,
}) {
    const cleanText = typeof text === "string" ? text.trim() : "";
    const hasCipher =
        typeof ciphertext === "string" &&
        ciphertext.trim().length > 0 &&
        typeof nonce === "string" &&
        nonce.trim().length > 0;
    const isSenderKeyPayload =
        hasCipher &&
        Number.isInteger(Number(senderKeyId)) &&
        Number.isInteger(Number(senderChainIter)) &&
        typeof senderSignature === "string" &&
        senderSignature.trim().length > 0;

    if (!cleanText && !hasCipher) {
        return { error: "Message text or encrypted payload is required" };
    }
    if (cleanText.length > 4000) {
        return { error: "Message is too long" };
    }
    if (hasCipher) {
        if (ciphertext.length > 32_768 || nonce.length > 256) {
            return { error: "Encrypted payload exceeds size limits" };
        }
        if (senderDeviceId && !isUuid(senderDeviceId)) {
            return { error: "Invalid senderDeviceId" };
        }
        if (
            !isSenderKeyPayload &&
            (!keyEnvelopes ||
                typeof keyEnvelopes !== "object" ||
                Array.isArray(keyEnvelopes))
        ) {
            return { error: "keyEnvelopes object is required for E2EE messages" };
        }
    }

    let cleanAttachmentMeta = null;
    if (attachmentMeta !== undefined && attachmentMeta !== null) {
        if (
            typeof attachmentMeta !== "object" ||
            Array.isArray(attachmentMeta) ||
            typeof attachmentMeta.objectKey !== "string"
        ) {
            return { error: "Invalid attachmentMeta" };
        }
        cleanAttachmentMeta = {
            objectKey: attachmentMeta.objectKey.slice(0, 256),
            sizeBytes: Number(attachmentMeta.sizeBytes) || 0,
        };
    }

    return {
        cleanText: hasCipher ? "" : cleanText,
        hasCipher,
        ciphertext: hasCipher ? ciphertext.trim() : null,
        nonce: hasCipher ? nonce.trim() : null,
        senderDeviceId: hasCipher && senderDeviceId ? senderDeviceId : null,
        keyEnvelopes: hasCipher ? keyEnvelopes || {} : null,
        senderKeyId: isSenderKeyPayload ? Number(senderKeyId) : null,
        senderChainIter: isSenderKeyPayload ? Number(senderChainIter) : null,
        senderSignature: isSenderKeyPayload ? senderSignature.trim() : null,
        attachmentMeta: cleanAttachmentMeta,
    };
}

export async function createMessage({
    conversationId,
    senderId,
    text,
    ciphertext = null,
    nonce = null,
    senderDeviceId = null,
    keyEnvelopes = null,
    senderKeyId = null,
    senderChainIter = null,
    senderSignature = null,
    replyToId = null,
    attachmentMeta = null,
    clientMsgId = null,
    recipientOnline = false,
}) {
    if (!isUuid(conversationId)) {
        return { error: "Invalid conversation id", status: 400 };
    }

    const validated = validateEnvelopeInput({
        text,
        ciphertext,
        nonce,
        senderDeviceId,
        keyEnvelopes,
        senderKeyId,
        senderChainIter,
        senderSignature,
        attachmentMeta,
    });
    if (validated.error) {
        return { error: validated.error, status: 400 };
    }

    const access = await getConversationPeerIds(conversationId, senderId);
    if (!access) {
        return { error: "Conversation not found", status: 404 };
    }

    if (!access.isGroup) {
        const blockStatus = await isBlockedBetween(senderId, access.peerId);
        if (blockStatus.anyBlocked) {
            return {
                error: blockStatus.blockedByMe
                    ? "You blocked this user. Unblock them to send messages."
                    : "Message could not be delivered because this user is unavailable.",
                status: 403,
            };
        }
    }

    let validReplyToId = null;
    if (replyToId) {
        if (!isUuid(replyToId)) {
            return { error: "Invalid replyToId", status: 400 };
        }
        const replyTarget = await prisma.message.findFirst({
            where: { id: replyToId, conversationId },
            select: { id: true },
        });
        if (!replyTarget) {
            return { error: "Reply target message not found", status: 404 };
        }
        validReplyToId = replyTarget.id;
    }

    const cleanClientMsgId =
        typeof clientMsgId === "string" && clientMsgId.trim()
            ? clientMsgId.trim().slice(0, 128)
            : null;

    if (cleanClientMsgId) {
        const existing = await prisma.message.findFirst({
            where: {
                conversationId,
                senderId,
                clientMsgId: cleanClientMsgId,
            },
            include: MESSAGE_INCLUDE,
        });
        if (existing) {
            return {
                row: existing,
                peerId: access.peerId,
                participantIds: access.participantIds,
                otherParticipantIds: access.otherParticipantIds,
                isGroup: access.isGroup,
                conversationTitle: access.title,
                deduplicated: true,
            };
        }
    }

    const messageId = crypto.randomUUID();
    const anyRecipientOnline = access.isGroup
        ? access.otherParticipantIds.some((uid) => isAuthUserOnline(uid))
        : recipientOnline;
    const initialStatus = anyRecipientOnline ? "delivered" : "sent";
    const now = new Date();

    try {
        const inserted = await prisma.$transaction(async (tx) => {
            const msg = await tx.message.create({
                data: {
                    id: messageId,
                    conversationId,
                    senderId,
                    clientMsgId: cleanClientMsgId,
                    messageType: "chat",
                    body: validated.cleanText,
                    ciphertext: validated.ciphertext,
                    nonce: validated.nonce,
                    senderDeviceId: validated.senderDeviceId,
                    keyEnvelopes: validated.keyEnvelopes,
                    senderKeyId: validated.senderKeyId,
                    senderChainIter: validated.senderChainIter,
                    senderSignature: validated.senderSignature,
                    replyToId: validReplyToId,
                    attachmentMeta: validated.attachmentMeta,
                    status: initialStatus,
                },
                include: MESSAGE_INCLUDE,
            });

            await tx.conversation.update({
                where: { id: conversationId },
                data: { updatedAt: now },
            });

            await tx.conversationParticipant.update({
                where: {
                    conversationId_userId: { conversationId, userId: senderId },
                },
                data: { lastReadAt: now },
            });

            return msg;
        });

        return {
            row: inserted,
            peerId: access.peerId,
            participantIds: access.participantIds,
            otherParticipantIds: access.otherParticipantIds,
            isGroup: access.isGroup,
            conversationTitle: access.title,
            deduplicated: false,
        };
    } catch (err) {
        if (
            cleanClientMsgId &&
            err &&
            (err.code === "P2002" || err.code === "23505")
        ) {
            const existing = await prisma.message.findFirst({
                where: {
                    conversationId,
                    senderId,
                    clientMsgId: cleanClientMsgId,
                },
                include: MESSAGE_INCLUDE,
            });
            if (existing) {
                return {
                    row: existing,
                    peerId: access.peerId,
                    participantIds: access.participantIds,
                    otherParticipantIds: access.otherParticipantIds,
                    isGroup: access.isGroup,
                    conversationTitle: access.title,
                    deduplicated: true,
                };
            }
        }
        throw err;
    }
}

export async function editMessage({
    conversationId,
    messageId,
    userId,
    text,
    ciphertext = null,
    nonce = null,
    senderDeviceId = null,
    keyEnvelopes = null,
    senderKeyId = null,
    senderChainIter = null,
    senderSignature = null,
}) {
    if (!isUuid(conversationId) || !isUuid(messageId)) {
        return { error: "Invalid conversation or message id", status: 400 };
    }

    const access = await getConversationPeerIds(conversationId, userId);
    if (!access) {
        return { error: "Conversation not found", status: 404 };
    }

    const existing = await prisma.message.findFirst({
        where: { id: messageId, conversationId },
    });
    if (!existing) {
        return { error: "Message not found", status: 404 };
    }
    if (existing.senderId !== userId) {
        return { error: "You can only edit your own messages", status: 403 };
    }
    if (existing.deletedAt || existing.messageType === "system") {
        return { error: "Cannot edit this message", status: 400 };
    }
    if (Date.now() - existing.createdAt.getTime() > EDIT_WINDOW_MS) {
        return {
            error: "Edit window (15 minutes) has expired",
            status: 403,
        };
    }

    const validated = validateEnvelopeInput({
        text,
        ciphertext,
        nonce,
        senderDeviceId,
        keyEnvelopes,
        senderKeyId,
        senderChainIter,
        senderSignature,
        attachmentMeta: existing.attachmentMeta,
    });
    if (validated.error) {
        return { error: validated.error, status: 400 };
    }

    const updated = await prisma.message.update({
        where: { id: messageId },
        data: {
            body: validated.cleanText,
            ciphertext: validated.ciphertext,
            nonce: validated.nonce,
            senderDeviceId: validated.senderDeviceId,
            keyEnvelopes: validated.keyEnvelopes,
            senderKeyId: validated.senderKeyId,
            senderChainIter: validated.senderChainIter,
            senderSignature: validated.senderSignature,
            editedAt: new Date(),
        },
        include: MESSAGE_INCLUDE,
    });

    return {
        row: updated,
        peerId: access.peerId,
        participantIds: access.participantIds,
        otherParticipantIds: access.otherParticipantIds,
    };
}

export async function deleteMessage({ conversationId, messageId, userId }) {
    if (!isUuid(conversationId) || !isUuid(messageId)) {
        return { error: "Invalid conversation or message id", status: 400 };
    }

    const access = await getConversationPeerIds(conversationId, userId);
    if (!access) {
        return { error: "Conversation not found", status: 404 };
    }

    const existing = await prisma.message.findFirst({
        where: { id: messageId, conversationId },
    });
    if (!existing) {
        return { error: "Message not found", status: 404 };
    }
    if (existing.senderId !== userId) {
        return { error: "You can only delete your own messages", status: 403 };
    }
    if (existing.deletedAt) {
        return {
            row: existing,
            peerId: access.peerId,
            participantIds: access.participantIds,
            otherParticipantIds: access.otherParticipantIds,
            alreadyDeleted: true,
        };
    }

    const updated = await prisma.message.update({
        where: { id: messageId },
        data: {
            body: "",
            ciphertext: null,
            nonce: null,
            senderDeviceId: null,
            keyEnvelopes: null,
            senderKeyId: null,
            senderChainIter: null,
            senderSignature: null,
            attachmentMeta: null,
            deletedAt: new Date(),
        },
        include: MESSAGE_INCLUDE,
    });

    return {
        row: updated,
        peerId: access.peerId,
        participantIds: access.participantIds,
        otherParticipantIds: access.otherParticipantIds,
        alreadyDeleted: false,
    };
}

export async function toggleMessageReaction({
    conversationId,
    messageId,
    userId,
    emoji,
    forceAction = null,
}) {
    if (!isUuid(conversationId) || !isUuid(messageId)) {
        return { error: "Invalid conversation or message id", status: 400 };
    }

    const cleanEmoji = typeof emoji === "string" ? emoji.trim() : "";
    if (!cleanEmoji || cleanEmoji.length > 16) {
        return { error: "Invalid reaction emoji", status: 400 };
    }

    const access = await getConversationPeerIds(conversationId, userId);
    if (!access) {
        return { error: "Conversation not found", status: 404 };
    }

    if (!access.isGroup) {
        const blockStatus = await isBlockedBetween(userId, access.peerId);
        if (blockStatus.anyBlocked) {
            return { error: "Reactions unavailable for blocked users", status: 403 };
        }
    }

    const msg = await prisma.message.findFirst({
        where: { id: messageId, conversationId },
        select: { id: true, deletedAt: true },
    });
    if (!msg) {
        return { error: "Message not found", status: 404 };
    }
    if (msg.deletedAt) {
        return { error: "Cannot react to a deleted message", status: 400 };
    }

    const existing = await prisma.messageReaction.findUnique({
        where: {
            messageId_userId_emoji: {
                messageId,
                userId,
                emoji: cleanEmoji,
            },
        },
    });

    let active = false;
    if (forceAction === "remove" || (forceAction !== "add" && existing)) {
        if (existing) {
            await prisma.messageReaction.delete({
                where: {
                    messageId_userId_emoji: {
                        messageId,
                        userId,
                        emoji: cleanEmoji,
                    },
                },
            });
        }
        active = false;
    } else {
        await prisma.messageReaction.upsert({
            where: {
                messageId_userId_emoji: {
                    messageId,
                    userId,
                    emoji: cleanEmoji,
                },
            },
            create: { messageId, userId, emoji: cleanEmoji },
            update: {},
        });
        active = true;
    }

    const allReactions = await prisma.messageReaction.findMany({
        where: { messageId },
        select: { userId: true, emoji: true },
        orderBy: { createdAt: "asc" },
    });

    return {
        messageId,
        conversationId,
        emoji: cleanEmoji,
        active,
        reactionsRaw: allReactions,
        reactions: aggregateReactions(allReactions, userId),
        peerId: access.peerId,
        participantIds: access.participantIds,
        otherParticipantIds: access.otherParticipantIds,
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

    await prisma.conversationParticipant.update({
        where: {
            conversationId_userId: { conversationId, userId },
        },
        data: { lastReadAt: new Date() },
    });

    let updatedIds = [];
    if (sendReadReceipt !== false) {
        const unreadMessages = await prisma.message.findMany({
            where: {
                conversationId,
                senderId: { not: userId },
                status: { not: "read" },
            },
            select: { id: true },
        });
        if (unreadMessages.length > 0) {
            updatedIds = unreadMessages.map((m) => m.id);
            await prisma.message.updateMany({
                where: {
                    id: { in: updatedIds },
                    status: { not: "read" },
                },
                data: { status: "read" },
            });
        }
    }

    return {
        ok: true,
        peerId: access.peerId,
        participantIds: access.participantIds,
        otherParticipantIds: access.otherParticipantIds,
        updatedIds,
    };
}

export async function clearConversationForUser(conversationId, userId) {
    if (!isUuid(conversationId)) {
        return { error: "Invalid conversation id", status: 400 };
    }

    const now = new Date();
    const res = await prisma.conversationParticipant.updateMany({
        where: { conversationId, userId },
        data: { clearedAt: now, lastReadAt: now },
    });

    if (res.count === 0) {
        return { error: "Conversation not found", status: 404 };
    }
    return { ok: true };
}

export async function updateUserLastSeen(userId) {
    if (!isUuid(userId)) return;
    await prisma.user.updateMany({
        where: { id: userId },
        data: { lastSeenAt: new Date() },
    });
}
