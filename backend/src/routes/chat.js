import express from "express";
import { getIceServers } from "../config.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import { requireAuth } from "../services/auth.js";
import { fetchSafeLinkPreview } from "../services/links.js";
import {
    blockUser,
    cancelConnectionRequest,
    clearConversationForUser,
    createMessage,
    deleteMessage,
    editMessage,
    getConversationMessages,
    getConversationPeerIds,
    getConversationSummaryForUser,
    getDiscoverUsers,
    getOrCreateDirectConversation,
    listBlockedUsers,
    listPendingConnectionRequests,
    listUserConversations,
    mapMessageRow,
    markConversationRead,
    respondToConnectionRequest,
    sendConnectionRequest,
    toggleMessageReaction,
    unblockUser,
} from "../services/chat.js";
import {
    addGroupMembers,
    createGroupConversation,
    fetchGroupSenderKeysForDevice,
    publishGroupSenderKeys,
    removeOrLeaveGroupMember,
    updateGroupMemberRole,
    updateGroupMetadata,
} from "../services/groups.js";
import {
    ensureDefaultKryptBotConversationForUser,
    maybeReplyAsKryptBot,
} from "../services/kryptbot.js";
import { isAuthUserOnline } from "../ws/presence.js";
import { notifyConnectionRequestPush } from "../services/push.js";
import {
    emitDeliveryReceiptToSender,
    emitMessageDeleteToParticipants,
    emitMessageEditToParticipants,
    emitMessageReactionToParticipants,
    emitMessageToParticipants,
    emitReadReceiptToParticipants,
    emitToUser,
} from "../ws/websocket.js";

export function createChatRouter() {
    const router = express.Router();
    const linkPreviewRateLimiter = createRateLimiter({
        windowMs: 60_000,
        max: 30,
        keyGenerator: (req) => req.user?.id || req.ip || "unknown",
    });

    router.get(
        "/links/preview",
        requireAuth,
        linkPreviewRateLimiter,
        async (req, res) => {
            const rawUrl = typeof req.query.url === "string" ? req.query.url : "";
            const result = await fetchSafeLinkPreview(rawUrl);
            if (result.error) {
                res.status(result.status || 400).json({ error: result.error });
                return;
            }
            res.json(result);
        }
    );

    router.get("/users/blocked", requireAuth, async (req, res) => {
        const blockedUsers = await listBlockedUsers(req.user.id);
        res.json({ blockedUsers });
    });

    router.post("/users/:userId/block", requireAuth, async (req, res) => {
        const result = await blockUser(req.user.id, req.params.userId);
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        res.json(result);
    });

    router.delete("/users/:userId/block", requireAuth, async (req, res) => {
        const result = await unblockUser(req.user.id, req.params.userId);
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        res.json(result);
    });

    router.get("/users/discover", requireAuth, async (req, res) => {
        const q = typeof req.query.q === "string" ? req.query.q : "";
        const contacts = await getDiscoverUsers(req.user.id, q);
        res.json({ contacts });
    });

    router.get("/connections/pending", requireAuth, async (req, res) => {
        const pending = await listPendingConnectionRequests(req.user.id);
        res.json(pending);
    });

    router.post("/connections/request", requireAuth, async (req, res) => {
        const { targetUserId, username } = req.body || {};
        const result = await sendConnectionRequest(req.user.id, {
            targetUserId,
            username,
        });
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        if (result.created && result.request) {
            emitToUser(result.request.recipientId, {
                type: "connection:request",
                request: {
                    ...result.request,
                    peer: {
                        id: req.user.id,
                        name: req.user.name,
                        username: `@${req.user.username}`,
                        bio: req.user.bio,
                        avatar: req.user.avatar || "",
                        online: true,
                    },
                },
            });
            void notifyConnectionRequestPush({
                requester: req.user,
                recipientId: result.request.recipientId,
                requestId: result.request.id,
            });
        } else if (result.status === "connected" && result.requesterId) {
            emitToUser(result.requesterId, {
                type: "connection:accepted",
                requestId: result.requestId,
                peerId: req.user.id,
                conversation: result.conversation || null,
            });
        }
        res.status(result.created ? 201 : 200).json(result);
    });

    router.delete("/connections/:id", requireAuth, async (req, res) => {
        const result = await cancelConnectionRequest(req.params.id, req.user.id);
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        if (result.recipientId) {
            emitToUser(result.recipientId, {
                type: "connection:cancelled",
                requestId: result.requestId,
                peerId: req.user.id,
            });
        }
        res.json(result);
    });

    router.post("/connections/:id/respond", requireAuth, async (req, res) => {
        const { action } = req.body || {};
        const result = await respondToConnectionRequest(
            req.params.id,
            req.user.id,
            action
        );
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        if (result.requesterId) {
            emitToUser(result.requesterId, {
                type:
                    result.status === "connected"
                        ? "connection:accepted"
                        : "connection:declined",
                requestId: result.requestId,
                peerId: req.user.id,
                conversation: result.conversation || null,
            });
        }
        res.json(result);
    });

    router.get("/webrtc/ice-config", requireAuth, (req, res) => {
        res.json({ iceServers: getIceServers(req.user.id) });
    });

    async function emitGroupUpdateToParticipants(
        conversationId,
        participantIds = [],
        systemMessageRow = null
    ) {
        const uniqueIds = Array.from(new Set(participantIds.filter(Boolean)));
        await Promise.all(
            uniqueIds.map(async (uid) => {
                const summary = await getConversationSummaryForUser(
                    conversationId,
                    uid
                );
                if (summary) {
                    emitToUser(uid, {
                        type: "group:updated",
                        conversation: summary,
                    });
                }
            })
        );
        if (systemMessageRow) {
            emitMessageToParticipants({
                row: systemMessageRow,
                senderId: systemMessageRow.senderId,
                participantIds: uniqueIds,
                isGroup: true,
            });
        }
    }

    router.get("/conversations", requireAuth, async (req, res) => {
        await ensureDefaultKryptBotConversationForUser(req.user.id).catch(
            () => {}
        );
        const conversations = await listUserConversations(req.user.id);
        res.json({ conversations });
    });

    router.post("/conversations/direct", requireAuth, async (req, res) => {
        const { targetUserId } = req.body || {};
        const result = await getOrCreateDirectConversation(
            req.user.id,
            targetUserId
        );
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        res.json({ conversation: result.conversation });
    });

    router.post("/conversations/group", requireAuth, async (req, res) => {
        const { title, description, avatar, memberIds } = req.body || {};
        const result = await createGroupConversation({
            creatorId: req.user.id,
            title,
            description,
            avatar,
            memberIds,
        });
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        void emitGroupUpdateToParticipants(
            result.conversation.id,
            result.participantIds,
            result.systemMessageRow
        );
        res.status(201).json({ conversation: result.conversation });
    });

    router.patch("/conversations/:id", requireAuth, async (req, res) => {
        const { title, description, avatar } = req.body || {};
        const result = await updateGroupMetadata({
            conversationId: req.params.id,
            userId: req.user.id,
            title,
            description,
            avatar,
        });
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        void emitGroupUpdateToParticipants(
            req.params.id,
            result.participantIds,
            result.systemMessageRow
        );
        res.json({ conversation: result.conversation });
    });

    router.post("/conversations/:id/members", requireAuth, async (req, res) => {
        const { memberIds } = req.body || {};
        const result = await addGroupMembers({
            conversationId: req.params.id,
            actorId: req.user.id,
            memberIds,
        });
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        void emitGroupUpdateToParticipants(
            req.params.id,
            result.participantIds,
            result.systemMessageRow
        );
        res.json({
            conversation: result.conversation,
            addedIds: result.addedIds,
        });
    });

    router.patch(
        "/conversations/:id/members/:userId",
        requireAuth,
        async (req, res) => {
            const { role } = req.body || {};
            const result = await updateGroupMemberRole({
                conversationId: req.params.id,
                actorId: req.user.id,
                targetUserId: req.params.userId,
                role,
            });
            if (result.error) {
                res.status(result.status || 400).json({ error: result.error });
                return;
            }
            void emitGroupUpdateToParticipants(
                req.params.id,
                result.participantIds
            );
            res.json({ conversation: result.conversation });
        }
    );

    router.delete(
        "/conversations/:id/members/:userId",
        requireAuth,
        async (req, res) => {
            const result = await removeOrLeaveGroupMember({
                conversationId: req.params.id,
                actorId: req.user.id,
                targetUserId: req.params.userId,
            });
            if (result.error) {
                res.status(result.status || 400).json({ error: result.error });
                return;
            }
            if (result.removedUserId) {
                emitToUser(result.removedUserId, {
                    type: "group:removed",
                    conversationId: req.params.id,
                });
            }
            if (!result.deleted && result.remainingIds?.length > 0) {
                void emitGroupUpdateToParticipants(
                    req.params.id,
                    result.remainingIds,
                    result.systemMessageRow
                );
            }
            res.json({
                ok: true,
                deleted: result.deleted,
                removedUserId: result.removedUserId,
            });
        }
    );

    router.post("/conversations/:id/leave", requireAuth, async (req, res) => {
        const result = await removeOrLeaveGroupMember({
            conversationId: req.params.id,
            actorId: req.user.id,
            targetUserId: req.user.id,
        });
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        emitToUser(req.user.id, {
            type: "group:removed",
            conversationId: req.params.id,
        });
        if (!result.deleted && result.remainingIds?.length > 0) {
            void emitGroupUpdateToParticipants(
                req.params.id,
                result.remainingIds,
                result.systemMessageRow
            );
        }
        res.json({ ok: true, deleted: result.deleted });
    });

    router.put(
        "/conversations/:id/sender-keys",
        requireAuth,
        async (req, res) => {
            const { senderSessionId, epoch, keyId, distributions } =
                req.body || {};
            const authSessionId = req.tokenPayload?.jti;
            if (
                senderSessionId &&
                authSessionId &&
                senderSessionId !== authSessionId
            ) {
                res.status(403).json({
                    error: "Cannot publish sender keys for another session",
                });
                return;
            }
            const sessionId = authSessionId || senderSessionId;
            const result = await publishGroupSenderKeys({
                conversationId: req.params.id,
                senderUserId: req.user.id,
                senderSessionId: sessionId,
                epoch,
                keyId,
                distributions,
            });
            if (result.error) {
                res.status(result.status || 400).json({ error: result.error });
                return;
            }
            for (const uid of result.recipientUserIds || []) {
                emitToUser(uid, {
                    type: "group:sender-key",
                    conversationId: req.params.id,
                    senderUserId: req.user.id,
                    senderSessionId: sessionId,
                    epoch: Number(epoch),
                    keyId,
                });
            }
            res.json({ ok: true, stored: result.stored });
        }
    );

    router.get(
        "/conversations/:id/sender-keys",
        requireAuth,
        async (req, res) => {
            const requestedSessionId =
                typeof req.query.sessionId === "string" && req.query.sessionId
                    ? req.query.sessionId
                    : null;
            const authSessionId = req.tokenPayload?.jti;
            if (
                requestedSessionId &&
                authSessionId &&
                requestedSessionId !== authSessionId
            ) {
                res.status(403).json({
                    error: "Cannot read sender keys belonging to another session",
                });
                return;
            }
            const sessionId = authSessionId || requestedSessionId;
            const result = await fetchGroupSenderKeysForDevice({
                conversationId: req.params.id,
                userId: req.user.id,
                sessionId,
            });
            if (result.error) {
                res.status(result.status || 400).json({ error: result.error });
                return;
            }
            res.json(result);
        }
    );

    router.get("/conversations/:id/messages", requireAuth, async (req, res) => {
        const before =
            typeof req.query.before === "string" ? req.query.before : null;
        const limit = req.query.limit ? Number(req.query.limit) : 30;
        const result = await getConversationMessages(req.params.id, req.user.id, {
            before,
            limit,
        });
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        if (Array.isArray(result.deliveredUpdates)) {
            result.deliveredUpdates.forEach((upd) => {
                emitDeliveryReceiptToSender({
                    conversationId: upd.conversationId,
                    senderId: upd.senderId,
                    recipientId: req.user.id,
                    messageIds: upd.messageIds,
                });
            });
        }
        res.json({
            messages: result.messages,
            hasMore: result.hasMore,
            nextCursor: result.nextCursor,
        });
    });

    router.post("/conversations/:id/messages", requireAuth, async (req, res) => {
        const access = await getConversationPeerIds(req.params.id, req.user.id);
        if (!access) {
            res.status(404).json({ error: "Conversation not found" });
            return;
        }

        const {
            text,
            ciphertext,
            nonce,
            senderDeviceId,
            keyEnvelopes,
            senderKeyId,
            senderChainIter,
            senderSignature,
            replyToId,
            attachmentMeta,
            clientMsgId,
        } = req.body || {};
        const recipientOnline = access.isGroup
            ? access.otherParticipantIds.some((uid) => isAuthUserOnline(uid))
            : isAuthUserOnline(access.peerId);
        const result = await createMessage({
            conversationId: req.params.id,
            senderId: req.user.id,
            text,
            ciphertext,
            nonce,
            senderDeviceId,
            keyEnvelopes,
            senderKeyId,
            senderChainIter,
            senderSignature,
            replyToId,
            attachmentMeta,
            clientMsgId,
            recipientOnline,
        });
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }

        if (!result.deduplicated) {
            emitMessageToParticipants({
                row: result.row,
                senderId: req.user.id,
                peerId: result.peerId,
                participantIds: result.participantIds,
                isGroup: result.isGroup,
                conversationTitle: result.conversationTitle,
            });
            void maybeReplyAsKryptBot({
                conversationId: req.params.id,
                senderId: req.user.id,
                peerId: result.peerId,
                text,
                emitToUserFn: emitToUser,
                emitMessageFn: emitMessageToParticipants,
                isUserOnlineFn: isAuthUserOnline,
            });
        }

        res.status(result.deduplicated ? 200 : 201).json({
            message: mapMessageRow(result.row, req.user.id),
        });
    });

    router.patch(
        "/conversations/:id/messages/:msgId",
        requireAuth,
        async (req, res) => {
            const {
                text,
                ciphertext,
                nonce,
                senderDeviceId,
                keyEnvelopes,
                senderKeyId,
                senderChainIter,
                senderSignature,
            } = req.body || {};
            const result = await editMessage({
                conversationId: req.params.id,
                messageId: req.params.msgId,
                userId: req.user.id,
                text,
                ciphertext,
                nonce,
                senderDeviceId,
                keyEnvelopes,
                senderKeyId,
                senderChainIter,
                senderSignature,
            });
            if (result.error) {
                res.status(result.status || 400).json({ error: result.error });
                return;
            }
            emitMessageEditToParticipants({
                row: result.row,
                senderId: req.user.id,
                peerId: result.peerId,
                participantIds: result.participantIds,
            });
            res.json({ message: mapMessageRow(result.row, req.user.id) });
        }
    );

    router.delete(
        "/conversations/:id/messages/:msgId",
        requireAuth,
        async (req, res) => {
            const result = await deleteMessage({
                conversationId: req.params.id,
                messageId: req.params.msgId,
                userId: req.user.id,
            });
            if (result.error) {
                res.status(result.status || 400).json({ error: result.error });
                return;
            }
            if (!result.alreadyDeleted) {
                emitMessageDeleteToParticipants({
                    row: result.row,
                    senderId: req.user.id,
                    peerId: result.peerId,
                    participantIds: result.participantIds,
                });
            }
            res.json({ message: mapMessageRow(result.row, req.user.id) });
        }
    );

    router.post(
        "/conversations/:id/messages/:msgId/reactions",
        requireAuth,
        async (req, res) => {
            const { emoji, action } = req.body || {};
            const result = await toggleMessageReaction({
                conversationId: req.params.id,
                messageId: req.params.msgId,
                userId: req.user.id,
                emoji,
                forceAction: action || null,
            });
            if (result.error) {
                res.status(result.status || 400).json({ error: result.error });
                return;
            }
            emitMessageReactionToParticipants({
                conversationId: req.params.id,
                messageId: req.params.msgId,
                actorId: req.user.id,
                peerId: result.peerId,
                participantIds: result.participantIds,
                reactionsRaw: result.reactionsRaw,
            });
            res.json({
                messageId: result.messageId,
                emoji: result.emoji,
                active: result.active,
                reactions: result.reactions,
            });
        }
    );

    router.post("/conversations/:id/read", requireAuth, async (req, res) => {
        const sendReadReceipt = req.body?.sendReadReceipt !== false;
        const result = await markConversationRead({
            conversationId: req.params.id,
            userId: req.user.id,
            sendReadReceipt,
        });
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }

        if (sendReadReceipt && result.updatedIds.length > 0) {
            emitReadReceiptToParticipants({
                conversationId: req.params.id,
                readerId: req.user.id,
                peerId: result.peerId,
                participantIds: result.participantIds,
                messageIds: result.updatedIds,
            });
        }

        res.json({ ok: true, updatedIds: result.updatedIds });
    });

    router.delete(
        "/conversations/:id/messages",
        requireAuth,
        async (req, res) => {
            const result = await clearConversationForUser(
                req.params.id,
                req.user.id
            );
            if (result.error) {
                res.status(result.status || 400).json({ error: result.error });
                return;
            }
            res.json({ ok: true });
        }
    );

    return router;
}
