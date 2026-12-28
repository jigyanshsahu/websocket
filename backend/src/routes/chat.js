import express from "express";
import { getIceServers } from "../config.js";
import { requireAuth } from "../services/auth.js";
import {
    blockUser,
    cancelConnectionRequest,
    clearConversationForUser,
    createMessage,
    deleteMessage,
    editMessage,
    getConversationMessages,
    getConversationPeerIds,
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

    router.get("/conversations", requireAuth, async (req, res) => {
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
            replyToId,
            attachmentMeta,
            clientMsgId,
        } = req.body || {};
        const result = await createMessage({
            conversationId: req.params.id,
            senderId: req.user.id,
            text,
            ciphertext,
            nonce,
            senderDeviceId,
            keyEnvelopes,
            replyToId,
            attachmentMeta,
            clientMsgId,
            recipientOnline: isAuthUserOnline(access.peerId),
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
            });
            if (result.error) {
                res.status(result.status || 400).json({ error: result.error });
                return;
            }
            emitMessageEditToParticipants({
                row: result.row,
                senderId: req.user.id,
                peerId: result.peerId,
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
