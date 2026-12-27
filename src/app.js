import express from "express";
import { config, getIceServers } from "./config.js";
import { pingDb } from "./db.js";
import { getStats, getUsersList, isAuthUserOnline } from "./state.js";
import {
    blockUser,
    cancelConnectionRequest,
    clearConversationForUser,
    createMessage,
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
    toggleUserContact,
    unblockUser,
} from "./chat.js";
import {
    emitDeliveryReceiptToSender,
    emitMessageToParticipants,
    emitReadReceiptToParticipants,
    emitToUser,
} from "./websocket.js";
import {
    clearSessionCookie,
    createOtpChallenge,
    createSession,
    createUser,
    extractToken,
    findUserByPhone,
    isUsernameAvailable,
    listUserSessions,
    normalizePhone,
    requireAuth,
    revokeOtherSessions,
    revokeSession,
    revokeToken,
    sanitizeUsername,
    setSessionCookie,
    signToken,
    toPublicUser,
    updateUser,
    verifyOtpChallenge,
    verifyToken,
} from "./auth.js";

export function createApp({ isShuttingDown = () => false } = {}) {
    const app = express();

    app.disable("x-powered-by");

    // Basic security headers (no extra dependencies required)
    app.use((req, res, next) => {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("X-Frame-Options", "DENY");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
        next();
    });

    // CORS headers (supports credentialed cookie requests from local web origin)
    app.use((req, res, next) => {
        const origin = req.headers.origin;
        if (config.corsOrigin === "*" && origin) {
            res.setHeader("Access-Control-Allow-Origin", origin);
            res.setHeader("Vary", "Origin");
        } else {
            res.setHeader("Access-Control-Allow-Origin", config.corsOrigin);
        }
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
        if (req.method === "OPTIONS") {
            res.sendStatus(204);
            return;
        }
        next();
    });

    app.use(express.json({ limit: "512kb" }));

    // Lightweight request logger
    app.use((req, res, next) => {
        const start = Date.now();
        res.on("finish", () => {
            const duration = Date.now() - start;
            console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms`);
        });
        next();
    });

    // Health & readiness probes
    app.get("/health", (_req, res) => {
        res.status(200).json({ status: "ok" });
    });

    app.get("/ready", async (_req, res) => {
        if (isShuttingDown()) {
            res.status(503).json({ status: "shutting_down" });
            return;
        }
        try {
            await pingDb();
            res.status(200).json({ status: "ready", database: "connected" });
        } catch {
            res.status(503).json({ status: "db_unavailable" });
        }
    });

    // Operational API endpoints (authenticated)
    app.get("/api/stats", requireAuth, (_req, res) => {
        res.json(getStats());
    });

    app.get("/api/users", requireAuth, (_req, res) => {
        res.json({ users: getUsersList() });
    });

    // --- Authentication API ---
    app.post("/api/auth/request-otp", async (req, res) => {
        const { countryCode = "+1", phone, mode = "login" } = req.body || {};
        const normalized = normalizePhone(countryCode, phone);
        if (!normalized) {
            res.status(400).json({ error: "Enter a valid phone number" });
            return;
        }

        const existing = await findUserByPhone(normalized);
        if (mode === "login" && !existing) {
            res.status(404).json({
                error: "No account found for this phone number. Please create an account.",
            });
            return;
        }
        if (mode === "register" && existing) {
            res.status(409).json({
                error: "An account already exists for this phone number. Please log in.",
            });
            return;
        }

        const code = createOtpChallenge(normalized);
        res.json({
            sent: true,
            phone: normalized,
            expiresInSeconds: Math.floor(config.otpTtlMs / 1000),
            demoCode: code,
        });
    });

    app.post("/api/auth/login", async (req, res) => {
        const { countryCode = "+1", phone, code } = req.body || {};
        const normalized = normalizePhone(countryCode, phone);
        if (!normalized) {
            res.status(400).json({ error: "Enter a valid phone number" });
            return;
        }

        const user = await findUserByPhone(normalized);
        if (!user) {
            res.status(404).json({ error: "No account found for this phone number" });
            return;
        }

        const check = verifyOtpChallenge(normalized, code);
        if (!check.ok) {
            res.status(401).json({ error: check.error });
            return;
        }

        const { token } = await createSession(user.id, req);
        const freshUser = await findUserByPhone(normalized);
        setSessionCookie(req, res, token);
        res.json({ user: toPublicUser(freshUser || user), token });
    });

    app.post("/api/auth/register/verify-otp", async (req, res) => {
        const { countryCode = "+1", phone, code } = req.body || {};
        const normalized = normalizePhone(countryCode, phone);
        if (!normalized) {
            res.status(400).json({ error: "Enter a valid phone number" });
            return;
        }

        if (await findUserByPhone(normalized)) {
            res.status(409).json({ error: "Phone number is already registered" });
            return;
        }

        const check = verifyOtpChallenge(normalized, code);
        if (!check.ok) {
            res.status(401).json({ error: check.error });
            return;
        }

        const registrationToken = signToken(
            { type: "registration", phone: normalized },
            15 * 60 * 1000
        );
        res.json({ verified: true, phone: normalized, registrationToken });
    });

    app.get("/api/auth/check-username", async (req, res) => {
        const raw = typeof req.query.username === "string" ? req.query.username : "";
        const clean = sanitizeUsername(raw);
        if (clean.length < 3 || clean.length > 24) {
            res.json({ available: false, username: clean, reason: "Must be 3–24 characters" });
            return;
        }
        res.json({
            available: await isUsernameAvailable(clean),
            username: clean,
        });
    });

    app.post("/api/auth/register/complete", async (req, res) => {
        const { registrationToken, fullName, username } = req.body || {};
        const regPayload = verifyToken(registrationToken);
        if (!regPayload || regPayload.type !== "registration" || !regPayload.phone) {
            res.status(401).json({
                error: "Registration session expired. Please verify your phone again.",
            });
            return;
        }

        if (await findUserByPhone(regPayload.phone)) {
            res.status(409).json({ error: "Account already exists for this phone number" });
            return;
        }

        const name = typeof fullName === "string" ? fullName.trim() : "";
        if (name.length < 2) {
            res.status(400).json({ error: "Full name must be at least 2 characters" });
            return;
        }

        const cleanUsername = sanitizeUsername(username);
        if (!(await isUsernameAvailable(cleanUsername))) {
            res.status(409).json({
                error: "Username must be 3–24 characters and not already taken",
            });
            return;
        }

        const created = await createUser({
            phone: regPayload.phone,
            name,
            username: cleanUsername,
        });
        if (created.error) {
            res.status(409).json({ error: created.error });
            return;
        }

        const { token } = await createSession(created.user.id, req);
        setSessionCookie(req, res, token);
        res.status(201).json({
            user: toPublicUser({ ...created.user, activeSessionsCount: 1 }),
            token,
        });
    });

    app.get("/api/auth/me", requireAuth, (req, res) => {
        res.json({ user: toPublicUser(req.user) });
    });

    app.patch("/api/auth/me", requireAuth, async (req, res) => {
        const {
            name,
            username,
            bio,
            avatar,
            appearance,
            readReceipts,
            messagePreviews,
        } = req.body || {};
        const result = await updateUser(req.user.id, {
            name,
            username,
            bio,
            avatar,
            appearance,
            readReceipts,
            messagePreviews,
        });
        if (!result) {
            res.status(404).json({ error: "User not found" });
            return;
        }
        if (result.error) {
            const status = result.error.includes("taken") ? 409 : 400;
            res.status(status).json({ error: result.error });
            return;
        }
        res.json({ user: toPublicUser(result.user) });
    });

    app.post("/api/auth/logout", async (req, res) => {
        const token = extractToken(req);
        const payload = verifyToken(token);
        if (payload) {
            await revokeToken(payload);
        }
        clearSessionCookie(res);
        res.json({ ok: true });
    });

    app.get("/api/auth/sessions", requireAuth, async (req, res) => {
        const sessions = await listUserSessions(
            req.user.id,
            req.tokenPayload?.jti
        );
        res.json({ sessions });
    });

    app.delete("/api/auth/sessions/:id", requireAuth, async (req, res) => {
        const revoked = await revokeSession(req.params.id, req.user.id);
        if (!revoked) {
            res.status(404).json({ error: "Session not found" });
            return;
        }
        res.json({ ok: true });
    });

    app.post("/api/auth/sessions/revoke-others", requireAuth, async (req, res) => {
        const revokedCount = await revokeOtherSessions(
            req.user.id,
            req.tokenPayload?.jti
        );
        res.json({ ok: true, revokedCount });
    });

    // --- Real-Time Chat & Directory API ---
    app.get("/api/users/blocked", requireAuth, async (req, res) => {
        const blockedUsers = await listBlockedUsers(req.user.id);
        res.json({ blockedUsers });
    });

    app.post("/api/users/:userId/block", requireAuth, async (req, res) => {
        const result = await blockUser(req.user.id, req.params.userId);
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        res.json(result);
    });

    app.delete("/api/users/:userId/block", requireAuth, async (req, res) => {
        const result = await unblockUser(req.user.id, req.params.userId);
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        res.json(result);
    });

    app.get("/api/users/discover", requireAuth, async (req, res) => {
        const q = typeof req.query.q === "string" ? req.query.q : "";
        const contacts = await getDiscoverUsers(req.user.id, q);
        res.json({ contacts });
    });

    app.get("/api/connections/pending", requireAuth, async (req, res) => {
        const pending = await listPendingConnectionRequests(req.user.id);
        res.json(pending);
    });

    app.post("/api/connections/request", requireAuth, async (req, res) => {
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

    app.delete("/api/connections/:id", requireAuth, async (req, res) => {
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

    app.post("/api/connections/:id/respond", requireAuth, async (req, res) => {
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

    app.get("/api/webrtc/ice-config", requireAuth, (_req, res) => {
        res.json({ iceServers: getIceServers() });
    });

    app.post("/api/contacts/:userId/toggle", requireAuth, async (req, res) => {
        const result = await toggleUserContact(req.user.id, req.params.userId);
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        res.json(result);
    });

    app.get("/api/conversations", requireAuth, async (req, res) => {
        const conversations = await listUserConversations(req.user.id);
        res.json({ conversations });
    });

    app.post("/api/conversations/direct", requireAuth, async (req, res) => {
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

    app.get("/api/conversations/:id/messages", requireAuth, async (req, res) => {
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

    app.post("/api/conversations/:id/messages", requireAuth, async (req, res) => {
        const access = await getConversationPeerIds(req.params.id, req.user.id);
        if (!access) {
            res.status(404).json({ error: "Conversation not found" });
            return;
        }

        const { text, clientMsgId } = req.body || {};
        const result = await createMessage({
            conversationId: req.params.id,
            senderId: req.user.id,
            text,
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

    app.post("/api/conversations/:id/read", requireAuth, async (req, res) => {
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

    app.delete("/api/conversations/:id/messages", requireAuth, async (req, res) => {
        const result = await clearConversationForUser(req.params.id, req.user.id);
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        res.json({ ok: true });
    });

    // 404 handler
    app.use((_req, res) => {
        res.status(404).json({ error: "Not Found" });
    });

    // Centralized error handler
    app.use((err, _req, res, _next) => {
        const status = err.status || err.statusCode || 500;
        const message = status >= 500 && config.isProduction
            ? "Internal Server Error"
            : (err.message || "Internal Server Error");

        if (status >= 500) {
            console.error("Unhandled HTTP error:", err);
        }

        res.status(status).json({ error: message });
    });

    return app;
}
