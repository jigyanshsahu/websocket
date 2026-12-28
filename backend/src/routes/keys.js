import express from "express";
import { requireAuth } from "../services/auth.js";
import {
    getKeyBackup,
    listActiveUserDeviceKeys,
    registerDeviceKey,
    upsertKeyBackup,
} from "../services/keys.js";

export function createKeysRouter() {
    const router = express.Router();

    router.post("/device", requireAuth, async (req, res) => {
        const { publicKey, keyAlgorithm } = req.body || {};
        const result = await registerDeviceKey({
            userId: req.user.id,
            sessionId: req.tokenPayload?.jti,
            publicKey,
            keyAlgorithm,
        });
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        res.status(201).json(result);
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
