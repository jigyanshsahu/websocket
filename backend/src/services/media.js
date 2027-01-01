import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { signToken, verifyToken } from "./auth.js";

const SAFE_OBJECT_KEY_RE = /^attachments\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.enc$/i;

let cachedS3Client = null;
let cachedS3ConfigKey = "";

export function isS3Configured(cfg = config) {
    return Boolean(cfg.s3Endpoint && cfg.s3AccessKey && cfg.s3SecretKey && cfg.s3Bucket);
}

function getS3Client(cfg = config) {
    const endpoint = cfg.s3PublicEndpoint || cfg.s3Endpoint;
    const key = `${endpoint}|${cfg.s3Region}|${cfg.s3AccessKey}|${cfg.s3Bucket}`;
    if (!cachedS3Client || cachedS3ConfigKey !== key) {
        cachedS3Client = new S3Client({
            region: cfg.s3Region,
            endpoint,
            forcePathStyle: true,
            credentials: {
                accessKeyId: cfg.s3AccessKey,
                secretAccessKey: cfg.s3SecretKey,
            },
        });
        cachedS3ConfigKey = key;
    }
    return cachedS3Client;
}

export function isSafeObjectKey(objectKey) {
    return typeof objectKey === "string" && SAFE_OBJECT_KEY_RE.test(objectKey);
}

export function getLocalObjectPath(objectKey, baseDir = config.mediaLocalDir) {
    const safeRel = objectKey.replace(/\//g, path.sep);
    return path.resolve(baseDir, safeRel);
}

export async function createPresignedUpload({
    userId,
    sizeBytes,
    mimeType = "application/octet-stream",
    cfg = config,
}) {
    const size = Number(sizeBytes);
    if (!Number.isFinite(size) || size <= 0) {
        return { error: "Attachment size must be greater than 0", status: 400 };
    }
    if (size > cfg.mediaMaxBytes) {
        return {
            error: `Attachment exceeds ${Math.round(
                cfg.mediaMaxBytes / (1024 * 1024)
            )} MB limit`,
            status: 413,
        };
    }

    const objectKey = `attachments/${userId}/${crypto.randomUUID()}.enc`;

    if (isS3Configured(cfg)) {
        const s3 = getS3Client(cfg);
        const cmd = new PutObjectCommand({
            Bucket: cfg.s3Bucket,
            Key: objectKey,
            ContentType: "application/octet-stream",
            Metadata: {
                uploader: userId,
                originalMime: String(mimeType || "application/octet-stream").slice(
                    0,
                    120
                ),
            },
        });
        const uploadUrl = await getSignedUrl(s3, cmd, { expiresIn: 300 });
        return {
            storage: "s3",
            objectKey,
            uploadUrl,
            method: "PUT",
            headers: { "Content-Type": "application/octet-stream" },
            expiresInSeconds: 300,
        };
    }

    const token = signToken(
        { type: "media_upload", sub: userId, key: objectKey, maxBytes: size },
        5 * 60 * 1000
    );
    return {
        storage: "local",
        objectKey,
        uploadPath: `/api/media/local?token=${encodeURIComponent(token)}`,
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        expiresInSeconds: 300,
    };
}

export async function canUserAccessObjectKey(userId, objectKey) {
    if (!isSafeObjectKey(objectKey)) return false;
    if (objectKey.startsWith(`attachments/${userId}/`)) {
        return true;
    }

    const matchingMsg = await prisma.message.findFirst({
        where: {
            deletedAt: null,
            attachmentMeta: {
                path: ["objectKey"],
                equals: objectKey,
            },
            conversation: {
                participants: {
                    some: { userId },
                },
            },
        },
        select: { id: true },
    });

    return Boolean(matchingMsg);
}

export async function createPresignedDownload({
    userId,
    objectKey,
    cfg = config,
}) {
    if (!isSafeObjectKey(objectKey)) {
        return { error: "Invalid attachment key", status: 400 };
    }

    const allowed = await canUserAccessObjectKey(userId, objectKey);
    if (!allowed) {
        return { error: "Attachment not found", status: 404 };
    }

    if (isS3Configured(cfg)) {
        const s3 = getS3Client(cfg);
        const cmd = new GetObjectCommand({
            Bucket: cfg.s3Bucket,
            Key: objectKey,
        });
        const downloadUrl = await getSignedUrl(s3, cmd, { expiresIn: 300 });
        return {
            storage: "s3",
            objectKey,
            downloadUrl,
            expiresInSeconds: 300,
        };
    }

    const token = signToken(
        { type: "media_download", sub: userId, key: objectKey },
        5 * 60 * 1000
    );
    return {
        storage: "local",
        objectKey,
        downloadPath: `/api/media/local?token=${encodeURIComponent(token)}`,
        expiresInSeconds: 300,
    };
}

export async function saveLocalEncryptedBlob(token, bodyBuffer, cfg = config) {
    const payload = verifyToken(token);
    if (!payload || payload.type !== "media_upload" || !isSafeObjectKey(payload.key)) {
        return { error: "Invalid or expired upload token", status: 401 };
    }
    if (!Buffer.isBuffer(bodyBuffer) || bodyBuffer.length === 0) {
        return { error: "Empty upload payload", status: 400 };
    }
    if (bodyBuffer.length > cfg.mediaMaxBytes) {
        return { error: "Attachment exceeds max size", status: 413 };
    }
    if (
        Number.isFinite(Number(payload.maxBytes)) &&
        bodyBuffer.length > Number(payload.maxBytes) + 1024
    ) {
        return { error: "Attachment exceeds authorized upload size", status: 413 };
    }

    const filePath = getLocalObjectPath(payload.key, cfg.mediaLocalDir);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, bodyBuffer);
    return { ok: true, objectKey: payload.key, bytes: bodyBuffer.length };
}

export async function readLocalEncryptedBlob(token, cfg = config) {
    const payload = verifyToken(token);
    if (
        !payload ||
        payload.type !== "media_download" ||
        !isSafeObjectKey(payload.key)
    ) {
        return { error: "Invalid or expired download token", status: 401 };
    }

    const filePath = getLocalObjectPath(payload.key, cfg.mediaLocalDir);
    try {
        const data = await fs.readFile(filePath);
        return { ok: true, data };
    } catch {
        return { error: "Attachment not found", status: 404 };
    }
}
