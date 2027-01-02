import crypto from "crypto";
import { config } from "../config.js";
import { logger } from "../logger.js";

const ALLOWED_IMAGE_TYPES = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
]);

const AVATAR_TRANSFORMATION = "c_fill,g_face,w_512,h_512,q_auto,f_auto";

export function isCloudinaryConfigured(cfg = config) {
    return Boolean(
        cfg.cloudinaryCloudName &&
            cfg.cloudinaryApiKey &&
            cfg.cloudinaryApiSecret
    );
}

/**
 * Inspect file header bytes to ensure uploaded avatars are genuine images.
 */
export function detectImageMimeFromMagicBytes(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 12) return null;

    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        return "image/jpeg";
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
    ) {
        return "image/png";
    }
    // GIF: GIF87a / GIF89a
    if (
        buf.subarray(0, 6).toString("ascii") === "GIF87a" ||
        buf.subarray(0, 6).toString("ascii") === "GIF89a"
    ) {
        return "image/gif";
    }
    // WebP: RIFF....WEBP
    if (
        buf.subarray(0, 4).toString("ascii") === "RIFF" &&
        buf.subarray(8, 12).toString("ascii") === "WEBP"
    ) {
        return "image/webp";
    }

    return null;
}

/**
 * Compute Cloudinary SHA-1 request signature for signed uploads/destroys.
 */
export function buildCloudinarySignature(params, apiSecret) {
    const serialized = Object.keys(params)
        .filter((key) => params[key] !== undefined && params[key] !== "")
        .sort()
        .map((key) => `${key}=${params[key]}`)
        .join("&");
    return crypto
        .createHash("sha1")
        .update(`${serialized}${apiSecret}`)
        .digest("hex");
}

function buildPublicId(userId) {
    const safeId = String(userId || "").replace(/[^a-zA-Z0-9_-]/g, "");
    return `avatar_${safeId}`;
}

export async function uploadAvatarToCloudinary({
    userId,
    buffer,
    cfg = config,
    fetchImpl = fetch,
}) {
    if (!isCloudinaryConfigured(cfg)) {
        const err = new Error(
            "Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in .env."
        );
        err.statusCode = 503;
        throw err;
    }

    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        const err = new Error("Please select an image file to upload.");
        err.statusCode = 400;
        throw err;
    }

    const maxBytes = cfg.avatarMaxBytes || 5 * 1024 * 1024;
    if (buffer.length > maxBytes) {
        const err = new Error(
            `Profile picture must be ${Math.round(maxBytes / (1024 * 1024))} MB or smaller.`
        );
        err.statusCode = 413;
        throw err;
    }

    const detectedMime = detectImageMimeFromMagicBytes(buffer);
    if (!detectedMime || !ALLOWED_IMAGE_TYPES.has(detectedMime)) {
        const err = new Error(
            "Only JPEG, PNG, WebP, or GIF images are supported."
        );
        err.statusCode = 400;
        throw err;
    }

    const folder = cfg.cloudinaryFolder || "krypt/avatars";
    const publicId = buildPublicId(userId);
    const timestamp = Math.floor(Date.now() / 1000);

    const signParams = {
        folder,
        invalidate: "true",
        overwrite: "true",
        public_id: publicId,
        timestamp: String(timestamp),
        transformation: AVATAR_TRANSFORMATION,
    };
    const signature = buildCloudinarySignature(
        signParams,
        cfg.cloudinaryApiSecret
    );

    const ext =
        detectedMime === "image/png"
            ? "png"
            : detectedMime === "image/webp"
            ? "webp"
            : detectedMime === "image/gif"
            ? "gif"
            : "jpg";

    const form = new FormData();
    form.append(
        "file",
        new Blob([buffer], { type: detectedMime }),
        `${publicId}.${ext}`
    );
    form.append("api_key", cfg.cloudinaryApiKey);
    form.append("timestamp", String(timestamp));
    form.append("signature", signature);
    form.append("folder", folder);
    form.append("public_id", publicId);
    form.append("overwrite", "true");
    form.append("invalidate", "true");
    form.append("transformation", AVATAR_TRANSFORMATION);

    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
        cfg.cloudinaryCloudName
    )}/image/upload`;

    const res = await fetchImpl(endpoint, {
        method: "POST",
        body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.secure_url) {
        const errMsg =
            data?.error?.message || `Cloudinary upload failed (${res.status})`;
        logger.warn("Cloudinary avatar upload failed", {
            status: res.status,
            errMsg,
        });
        const err = new Error(errMsg);
        err.statusCode = res.status === 401 || res.status === 403 ? 502 : 502;
        throw err;
    }

    return {
        url: data.secure_url,
        publicId: data.public_id || `${folder}/${publicId}`,
        width: data.width,
        height: data.height,
    };
}

export async function deleteAvatarFromCloudinary({
    userId,
    cfg = config,
    fetchImpl = fetch,
}) {
    if (!isCloudinaryConfigured(cfg)) return false;

    const folder = cfg.cloudinaryFolder || "krypt/avatars";
    const fullPublicId = `${folder}/${buildPublicId(userId)}`;
    const timestamp = Math.floor(Date.now() / 1000);
    const signParams = {
        invalidate: "true",
        public_id: fullPublicId,
        timestamp: String(timestamp),
    };
    const signature = buildCloudinarySignature(
        signParams,
        cfg.cloudinaryApiSecret
    );

    const form = new FormData();
    form.append("public_id", fullPublicId);
    form.append("api_key", cfg.cloudinaryApiKey);
    form.append("timestamp", String(timestamp));
    form.append("signature", signature);
    form.append("invalidate", "true");

    const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
        cfg.cloudinaryCloudName
    )}/image/destroy`;

    try {
        const res = await fetchImpl(endpoint, { method: "POST", body: form });
        return res.ok;
    } catch (err) {
        logger.warn("Cloudinary avatar destroy failed", { err });
        return false;
    }
}
