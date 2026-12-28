import express from "express";
import { config } from "../config.js";
import { requireAuth } from "../services/auth.js";
import {
    getVapidPublicKey,
    listUserPushSubscriptions,
    revokePushSubscription,
    upsertPushSubscription,
} from "../services/push.js";

export function createNotificationsRouter() {
    const router = express.Router();

    router.get("/vapid-public-key", (_req, res) => {
        const publicKey = getVapidPublicKey();
        res.json({
            enabled: Boolean(config.pushEnabled && publicKey),
            publicKey,
        });
    });

    router.get("/subscriptions", requireAuth, async (req, res) => {
        const subscriptions = await listUserPushSubscriptions(req.user.id);
        res.json({ subscriptions });
    });

    router.post("/subscribe", requireAuth, async (req, res) => {
        const { platform, provider, token, subscription, deviceLabel } =
            req.body || {};

        const result = await upsertPushSubscription({
            userId: req.user.id,
            sessionId: req.tokenPayload?.jti || null,
            platform,
            provider,
            token,
            subscription,
            deviceLabel:
                deviceLabel ||
                String(req.headers["user-agent"] || "").slice(0, 120),
        });
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        res.status(201).json(result);
    });

    router.delete("/subscribe", requireAuth, async (req, res) => {
        const token =
            typeof req.body?.token === "string"
                ? req.body.token
                : typeof req.query.token === "string"
                ? req.query.token
                : "";
        const provider =
            typeof req.body?.provider === "string"
                ? req.body.provider
                : typeof req.query.provider === "string"
                ? req.query.provider
                : null;

        if (!token.trim()) {
            res.status(400).json({ error: "token is required" });
            return;
        }

        const revoked = await revokePushSubscription({
            userId: req.user.id,
            token,
            provider,
        });
        res.json({ revoked });
    });

    return router;
}
