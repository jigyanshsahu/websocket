import express from "express";
import { requireAuth } from "../services/auth.js";
import {
    fetchPreKeyBundlesForUser,
    getAvailablePreKeyCount,
    getKeyBackup,
    listActiveUserDeviceKeys,
    registerDeviceKey,
    uploadPreKeyBundle,
    upsertKeyBackup,
} from "../services/keys.js";

export function createKeysRouter() {
    const router = express.Router();

    router.post("/device", requireAuth, async (req, res) => {
        const {
            publicKey,
            identitySignKey,
            signedPreKey,
            oneTimePreKeys,
            keyAlgorithm,
        } = req.body || {};
        const result = await registerDeviceKey({
            userId: req.user.id,
            sessionId: req.tokenPayload?.jti,
            publicKey,
            identitySignKey,
            signedPreKey,
            oneTimePreKeys,
            keyAlgorithm,
        });
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        res.status(201).json(result);
    });

    router.put("/prekeys", requireAuth, async (req, res) => {
        const { identitySignKey, signedPreKey, oneTimePreKeys } =
            req.body || {};
        const result = await uploadPreKeyBundle({
            userId: req.user.id,
            sessionId: req.tokenPayload?.jti,
            identitySignKey,
            signedPreKey,
            oneTimePreKeys,
        });
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        res.json(result);
    });

    router.get("/prekeys/count", requireAuth, async (req, res) => {
        const result = await getAvailablePreKeyCount(
            req.user.id,
            req.tokenPayload?.jti
        );
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        res.json(result);
    });

    router.get("/bundle/:userId", requireAuth, async (req, res) => {
        const result = await fetchPreKeyBundlesForUser(
            req.user.id,
            req.params.userId
        );
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        res.json(result);
    });

    router.get("/user/:userId", requireAuth, async (req, res) => {
        const result = await listActiveUserDeviceKeys(
            req.user.id,
            req.params.userId
        );
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        res.json(result);
    });

    router.get("/backup", requireAuth, async (req, res) => {
        const backup = await getKeyBackup(req.user.id);
        if (!backup) {
            res.status(404).json({ error: "No key backup found" });
            return;
        }
        res.json({ backup });
    });

    router.put("/backup", requireAuth, async (req, res) => {
        const { encryptedPrivateKeys, kdfSalt, kdfParams, version } =
            req.body || {};
        const result = await upsertKeyBackup(req.user.id, {
            encryptedPrivateKeys,
            kdfSalt,
            kdfParams,
            version,
        });
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        res.json(result);
    });

    return router;
}
