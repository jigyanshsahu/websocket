import crypto from "crypto";
import { prisma } from "../db.js";
import {
    getConversationSummaryForUser,
    isBlockedBetween,
    isUuid,
    MESSAGE_INCLUDE,
} from "./chat.js";

async function ensureConnectedUsers(actorId, candidateIds) {
    const cleanIds = [...new Set(candidateIds.filter((id) => isUuid(id) && id !== actorId))];
    if (cleanIds.length === 0) return { validIds: [] };

    const [users, contacts, blocked] = await Promise.all([
        prisma.user.findMany({
            where: { id: { in: cleanIds } },
            select: { id: true, name: true, username: true },
        }),
        prisma.userContact.findMany({
            where: {
                ownerId: actorId,
                contactId: { in: cleanIds },
            },
            select: { contactId: true },
        }),
        prisma.blockedUser.findMany({
            where: {
                OR: [
                    { blockerId: actorId, blockedId: { in: cleanIds } },
                    { blockerId: { in: cleanIds }, blockedId: actorId },
                ],
            },
            select: { blockerId: true, blockedId: true },
        }),
    ]);

    const foundMap = new Map(users.map((u) => [u.id, u]));
    const connectedSet = new Set(contacts.map((c) => c.contactId));
    const blockedSet = new Set();
    for (const b of blocked) {
        blockedSet.add(b.blockerId === actorId ? b.blockedId : b.blockerId);
    }

    for (const id of cleanIds) {
        if (!foundMap.has(id)) {
            return { error: "Selected user was not found", status: 404 };
        }
        if (blockedSet.has(id)) {
            return { error: "Cannot add a blocked user to a group", status: 403 };
        }
        if (!connectedSet.has(id)) {
            return {
                error: "You can only add connected contacts to a group",
                status: 403,
            };
        }
    }

    return { validIds: cleanIds, userMap: foundMap };
}

export async function createGroupConversation({
    creatorId,
    title,
    description = "",
    avatar = "",
    memberIds = [],
}) {
    if (!isUuid(creatorId)) {
        return { error: "Invalid user", status: 400 };
    }
    const cleanTitle = typeof title === "string" ? title.trim() : "";
    if (cleanTitle.length < 2 || cleanTitle.length > 120) {
        return { error: "Group title must be 2–120 characters", status: 400 };
    }
    if (!Array.isArray(memberIds)) {
        return { error: "memberIds must be an array", status: 400 };
    }

    const check = await ensureConnectedUsers(creatorId, memberIds);
    if (check.error) return check;
    if (check.validIds.length === 0) {
        return {
            error: "Select at least 1 connected contact to create a group",
            status: 400,
        };
    }
    if (check.validIds.length > 49) {
        return { error: "Groups are limited to 50 members", status: 400 };
    }

    const creator = await prisma.user.findUnique({
        where: { id: creatorId },
        select: { id: true, name: true },
    });
    if (!creator) {
        return { error: "Creator not found", status: 404 };
    }

    const cleanDescription =
        typeof description === "string" ? description.trim().slice(0, 500) : "";
    const cleanAvatar =
        typeof avatar === "string" ? avatar.trim().slice(0, 2000) : "";

    const convId = crypto.randomUUID();
    const sysMsgId = crypto.randomUUID();
    const now = new Date();

    const sysMessage = await prisma.$transaction(async (tx) => {
        await tx.conversation.create({
            data: {
                id: convId,
                directKey: null,
                isGroup: true,
                title: cleanTitle,
                description: cleanDescription,
                avatar: cleanAvatar,
                createdById: creatorId,
                senderKeyEpoch: 1,
                createdAt: now,
                updatedAt: now,
            },
        });

        await tx.conversationParticipant.createMany({
            data: [
                {
                    conversationId: convId,
                    userId: creatorId,
                    role: "admin",
                    joinedAt: now,
                    lastReadAt: now,
                },
                ...check.validIds.map((uid) => ({
                    conversationId: convId,
                    userId: uid,
                    role: "member",
                    joinedAt: now,
                    lastReadAt: null,
                })),
            ],
        });

        return tx.message.create({
            data: {
                id: sysMsgId,
                conversationId: convId,
                senderId: creatorId,
                messageType: "system",
                body: `${creator.name} created ${cleanTitle}`,
                status: "sent",
                createdAt: now,
            },
            include: MESSAGE_INCLUDE,
        });
    });

    const conversation = await getConversationSummaryForUser(convId, creatorId);
    const allParticipantIds = [creatorId, ...check.validIds];
    return {
        conversation,
        participantIds: allParticipantIds,
        systemMessageRow: sysMessage,
    };
}

export async function updateGroupMetadata({
    conversationId,
    userId,
    title,
    description,
    avatar,
}) {
    if (!isUuid(conversationId) || !isUuid(userId)) {
        return { error: "Invalid conversation or user id", status: 400 };
    }

    const cp = await prisma.conversationParticipant.findUnique({
        where: { conversationId_userId: { conversationId, userId } },
        include: {
            conversation: {
                include: { participants: { select: { userId: true } } },
            },
            user: { select: { name: true } },
        },
    });
    if (!cp || !cp.conversation.isGroup) {
        return { error: "Group conversation not found", status: 404 };
    }
    if (cp.role !== "admin") {
        return { error: "Only group admins can update group details", status: 403 };
    }

    const updateData = {};
    let renamedTo = null;
    if (typeof title === "string") {
        const cleanTitle = title.trim();
        if (cleanTitle.length < 2 || cleanTitle.length > 120) {
            return { error: "Group title must be 2–120 characters", status: 400 };
        }
        if (cleanTitle !== cp.conversation.title) {
            updateData.title = cleanTitle;
            renamedTo = cleanTitle;
        }
    }
    if (typeof description === "string") {
        updateData.description = description.trim().slice(0, 500);
    }
    if (typeof avatar === "string") {
        updateData.avatar = avatar.trim().slice(0, 2000);
    }

    const now = new Date();
    let sysMsgRow = null;
    await prisma.$transaction(async (tx) => {
        if (Object.keys(updateData).length > 0) {
            await tx.conversation.update({
                where: { id: conversationId },
                data: { ...updateData, updatedAt: now },
            });
        }
        if (renamedTo) {
            sysMsgRow = await tx.message.create({
                data: {
                    id: crypto.randomUUID(),
                    conversationId,
                    senderId: userId,
                    messageType: "system",
                    body: `${cp.user.name} renamed the group to ${renamedTo}`,
                    status: "sent",
                    createdAt: now,
                },
                include: MESSAGE_INCLUDE,
            });
        }
    });

    const conversation = await getConversationSummaryForUser(conversationId, userId);
    const participantIds = cp.conversation.participants.map((p) => p.userId);
    return { conversation, participantIds, systemMessageRow: sysMsgRow };
}

export async function addGroupMembers({
    conversationId,
    actorId,
    memberIds = [],
}) {
    if (!isUuid(conversationId) || !isUuid(actorId)) {
        return { error: "Invalid conversation or user id", status: 400 };
    }
    if (!Array.isArray(memberIds) || memberIds.length === 0) {
        return { error: "Select at least one contact to add", status: 400 };
    }

    const cp = await prisma.conversationParticipant.findUnique({
        where: { conversationId_userId: { conversationId, userId: actorId } },
        include: {
            conversation: {
                include: { participants: { select: { userId: true } } },
            },
            user: { select: { name: true } },
        },
    });
    if (!cp || !cp.conversation.isGroup) {
        return { error: "Group conversation not found", status: 404 };
    }
    if (cp.role !== "admin") {
        return { error: "Only group admins can add members", status: 403 };
    }

    const existingSet = new Set(
        cp.conversation.participants.map((p) => p.userId)
    );
    const candidateIds = memberIds.filter((id) => !existingSet.has(id));
    if (candidateIds.length === 0) {
        return { error: "Selected contacts are already in this group", status: 400 };
    }
    if (existingSet.size + candidateIds.length > 50) {
        return { error: "Groups are limited to 50 members", status: 400 };
    }

    const check = await ensureConnectedUsers(actorId, candidateIds);
    if (check.error) return check;

    const addedNames = check.validIds
        .map((id) => check.userMap.get(id)?.name || "Member")
        .join(", ");
    const now = new Date();

    const sysMsgRow = await prisma.$transaction(async (tx) => {
        await tx.conversationParticipant.createMany({
            data: check.validIds.map((uid) => ({
                conversationId,
                userId: uid,
                role: "member",
                joinedAt: now,
                lastReadAt: null,
            })),
            skipDuplicates: true,
        });

        await tx.conversation.update({
            where: { id: conversationId },
            data: {
                senderKeyEpoch: { increment: 1 },
                updatedAt: now,
            },
        });

        return tx.message.create({
            data: {
                id: crypto.randomUUID(),
                conversationId,
                senderId: actorId,
                messageType: "system",
                body: `${cp.user.name} added ${addedNames}`,
                status: "sent",
                createdAt: now,
            },
            include: MESSAGE_INCLUDE,
        });
    });

    const conversation = await getConversationSummaryForUser(conversationId, actorId);
    const participantIds = [
        ...cp.conversation.participants.map((p) => p.userId),
        ...check.validIds,
    ];
    return {
        conversation,
        addedIds: check.validIds,
        participantIds,
        systemMessageRow: sysMsgRow,
    };
}

export async function updateGroupMemberRole({
    conversationId,
    actorId,
    targetUserId,
    role,
}) {
    if (
        !isUuid(conversationId) ||
        !isUuid(actorId) ||
        !isUuid(targetUserId)
    ) {
        return { error: "Invalid identifier", status: 400 };
    }
    if (role !== "admin" && role !== "member") {
        return { error: "Role must be 'admin' or 'member'", status: 400 };
    }

    const [actorCp, targetCp] = await Promise.all([
        prisma.conversationParticipant.findUnique({
            where: { conversationId_userId: { conversationId, userId: actorId } },
            include: {
                conversation: {
                    include: { participants: { select: { userId: true } } },
                },
            },
        }),
        prisma.conversationParticipant.findUnique({
            where: {
                conversationId_userId: { conversationId, userId: targetUserId },
            },
        }),
    ]);

    if (!actorCp || !actorCp.conversation.isGroup) {
        return { error: "Group conversation not found", status: 404 };
    }
    if (actorCp.role !== "admin") {
        return { error: "Only group admins can change roles", status: 403 };
    }
    if (!targetCp) {
        return { error: "Target user is not a member of this group", status: 404 };
    }

    await prisma.conversationParticipant.update({
        where: { conversationId_userId: { conversationId, userId: targetUserId } },
        data: { role },
    });

    const conversation = await getConversationSummaryForUser(conversationId, actorId);
    const participantIds = actorCp.conversation.participants.map((p) => p.userId);
    return { conversation, participantIds };
}

export async function removeOrLeaveGroupMember({
    conversationId,
    actorId,
    targetUserId,
}) {
    if (
        !isUuid(conversationId) ||
        !isUuid(actorId) ||
        !isUuid(targetUserId)
    ) {
        return { error: "Invalid identifier", status: 400 };
    }

    const isSelfLeave = actorId === targetUserId;
    const [actorCp, targetCp] = await Promise.all([
        prisma.conversationParticipant.findUnique({
            where: { conversationId_userId: { conversationId, userId: actorId } },
            include: {
                conversation: {
                    include: {
                        participants: {
                            include: { user: { select: { name: true } } },
                            orderBy: { joinedAt: "asc" },
                        },
                    },
                },
                user: { select: { name: true } },
            },
        }),
        prisma.conversationParticipant.findUnique({
            where: {
                conversationId_userId: { conversationId, userId: targetUserId },
            },
            include: { user: { select: { name: true } } },
        }),
    ]);

    if (!actorCp || !actorCp.conversation.isGroup) {
        return { error: "Group conversation not found", status: 404 };
    }
    if (!isSelfLeave && actorCp.role !== "admin") {
        return { error: "Only group admins can remove members", status: 403 };
    }
    if (!targetCp) {
        return { error: "Member not found in this group", status: 404 };
    }

    const remaining = actorCp.conversation.participants.filter(
        (p) => p.userId !== targetUserId
    );
    const allBeforeIds = actorCp.conversation.participants.map((p) => p.userId);

    if (remaining.length === 0) {
        await prisma.conversation.delete({ where: { id: conversationId } });
        return {
            deleted: true,
            removedUserId: targetUserId,
            participantIds: allBeforeIds,
            remainingIds: [],
            systemMessageRow: null,
        };
    }

    const now = new Date();
    const sysText = isSelfLeave
        ? `${targetCp.user.name} left the group`
        : `${actorCp.user.name} removed ${targetCp.user.name}`;

    const sysMsgRow = await prisma.$transaction(async (tx) => {
        await tx.conversationParticipant.delete({
            where: {
                conversationId_userId: { conversationId, userId: targetUserId },
            },
        });

        await tx.groupSenderKeyDistribution.deleteMany({
            where: {
                conversationId,
                OR: [
                    { recipientUserId: targetUserId },
                    { senderUserId: targetUserId },
                ],
            },
        });

        const hasRemainingAdmin = remaining.some((p) => p.role === "admin");
        if (!hasRemainingAdmin && remaining[0]) {
            await tx.conversationParticipant.update({
                where: {
                    conversationId_userId: {
                        conversationId,
                        userId: remaining[0].userId,
                    },
                },
                data: { role: "admin" },
            });
        }

        await tx.conversation.update({
            where: { id: conversationId },
            data: {
                senderKeyEpoch: { increment: 1 },
                updatedAt: now,
            },
        });

        return tx.message.create({
            data: {
                id: crypto.randomUUID(),
                conversationId,
                senderId: actorId,
                messageType: "system",
                body: sysText,
                status: "sent",
                createdAt: now,
            },
            include: MESSAGE_INCLUDE,
        });
    });

    return {
        deleted: false,
        removedUserId: targetUserId,
        participantIds: allBeforeIds,
        remainingIds: remaining.map((p) => p.userId),
        systemMessageRow: sysMsgRow,
    };
}

export async function publishGroupSenderKeys({
    conversationId,
    senderUserId,
    senderSessionId,
    epoch,
    keyId,
    distributions = [],
}) {
    if (!isUuid(conversationId) || !isUuid(senderUserId) || !isUuid(senderSessionId)) {
        return { error: "Invalid identifier", status: 400 };
    }
    const cleanEpoch = Number(epoch);
    const cleanKeyId = Number(keyId);
    if (
        !Number.isInteger(cleanEpoch) ||
        cleanEpoch < 1 ||
        !Number.isInteger(cleanKeyId) ||
        cleanKeyId < 0
    ) {
        return { error: "Invalid epoch or keyId", status: 400 };
    }
    if (!Array.isArray(distributions) || distributions.length > 250) {
        return { error: "Invalid distributions payload", status: 400 };
    }

    const cp = await prisma.conversationParticipant.findUnique({
        where: { conversationId_userId: { conversationId, userId: senderUserId } },
        include: {
            conversation: {
                include: { participants: { select: { userId: true } } },
            },
        },
    });
    if (!cp || !cp.conversation.isGroup) {
        return { error: "Group conversation not found", status: 404 };
    }

    const memberSet = new Set(cp.conversation.participants.map((p) => p.userId));
    const accepted = [];
    for (const item of distributions) {
        if (
            !item ||
            !isUuid(item.recipientUserId) ||
            !isUuid(item.recipientSessionId) ||
            !memberSet.has(item.recipientUserId) ||
            !item.envelope ||
            typeof item.envelope !== "object"
        ) {
            continue;
        }
        accepted.push(item);
    }

    for (const item of accepted) {
        await prisma.groupSenderKeyDistribution.upsert({
            where: {
                conversationId_senderSessionId_recipientSessionId_epoch_keyId: {
                    conversationId,
                    senderSessionId,
                    recipientSessionId: item.recipientSessionId,
                    epoch: cleanEpoch,
                    keyId: cleanKeyId,
                },
            },
            create: {
                id: crypto.randomUUID(),
                conversationId,
                senderUserId,
                senderSessionId,
                recipientUserId: item.recipientUserId,
                recipientSessionId: item.recipientSessionId,
                epoch: cleanEpoch,
                keyId: cleanKeyId,
                envelopeJson: item.envelope,
            },
            update: {
                envelopeJson: item.envelope,
            },
        });
    }

    return {
        ok: true,
        stored: accepted.length,
        recipientUserIds: [...new Set(accepted.map((a) => a.recipientUserId))],
    };
}

export async function fetchGroupSenderKeysForDevice({
    conversationId,
    userId,
    sessionId,
}) {
    if (!isUuid(conversationId) || !isUuid(userId) || !isUuid(sessionId)) {
        return { error: "Invalid identifier", status: 400 };
    }
    const cp = await prisma.conversationParticipant.findUnique({
        where: { conversationId_userId: { conversationId, userId } },
        include: { conversation: { select: { isGroup: true, senderKeyEpoch: true } } },
    });
    if (!cp || !cp.conversation.isGroup) {
        return { error: "Group conversation not found", status: 404 };
    }

    const rows = await prisma.groupSenderKeyDistribution.findMany({
        where: {
            conversationId,
            recipientUserId: userId,
            recipientSessionId: sessionId,
        },
        orderBy: [{ epoch: "desc" }, { createdAt: "desc" }],
    });

    return {
        epoch: cp.conversation.senderKeyEpoch,
        distributions: rows.map((r) => ({
            id: r.id,
            conversationId: r.conversationId,
            senderUserId: r.senderUserId,
            senderSessionId: r.senderSessionId,
            recipientSessionId: r.recipientSessionId,
            epoch: r.epoch,
            keyId: r.keyId,
            envelope: r.envelopeJson,
            createdAt: r.createdAt.toISOString(),
        })),
    };
}
