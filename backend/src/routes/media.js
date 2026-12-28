import express from "express";
import { config } from "../config.js";
import { requireAuth } from "../services/auth.js";
import {
    createPresignedDownload,
    createPresignedUpload,
    readLocalEncryptedBlob,
    saveLocalEncryptedBlob,
} from "../services/media.js";

function resolveBaseOrigin(req) {
    const proto = req.headers["x-forwarded-proto"] || req.protocol || "http";
    const host = req.headers["x-forwarded-host"] || req.headers.host;
    return host ? `${proto}://${host}` : "";
}

export function createMediaRouter() {
    const router = express.Router();

    router.post("/presign-upload", requireAuth, async (req, res) => {
        const { sizeBytes, mimeType } = req.body || {};
        const result = await createPresignedUpload({
            userId: req.user.id,
            sizeBytes,
            mimeType,
        });
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        if (result.uploadPath) {
            const origin = resolveBaseOrigin(req);
            result.uploadUrl = `${origin}${result.uploadPath}`;
        }
        res.json(result);
    });

    router.get("/presign-download", requireAuth, async (req, res) => {
        const objectKey = typeof req.query.key === "string" ? req.query.key : "";
        const result = await createPresignedDownload({
            userId: req.user.id,
            objectKey,
        });
        if (result.error) {
            res.status(result.status || 400).json({ error: result.error });
            return;
        }
        if (result.downloadPath) {
            const origin = resolveBaseOrigin(req);
            result.downloadUrl = `${origin}${result.downloadPath}`;
        }
        res.json(result);
    });

    router.put(
        "/local",
        express.raw({
            type: "application/octet-stream",
            limit: config.mediaMaxBytes + 64 * 1024,
        }),
        async (req, res) => {
            const token =
                typeof req.query.token === "string" ? req.query.token : "";
            const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
            const result = await saveLocalEncryptedBlob(token, buf);
            if (result.error) {
                res.status(result.status || 400).json({ error: result.error });
                return;
            }
            res.status(200).json(result);
        }
    );

    router.get("/local", async (req, res) => {
        const token =
            typeof req.query.token === "string" ? req.query.token : "";
        const result = await readLocalEncryptedBlob(token);
        if (result.error) {
            res.status(result.status || 404).json({ error: result.error });
            return;
        }
        res.setHeader("Content-Type", "application/octet-stream");
        res.setHeader("Cache-Control", "private, max-age=300");
        res.send(result.data);
    });

    return router;
}
