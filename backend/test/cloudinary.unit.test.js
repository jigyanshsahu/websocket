import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { redactValue } from "../src/logger.js";
import {
    buildCloudinarySignature,
    deleteAvatarFromCloudinary,
    detectImageMimeFromMagicBytes,
    isCloudinaryConfigured,
    uploadAvatarToCloudinary,
} from "../src/services/cloudinary.js";

const SAMPLE_PNG = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const SAMPLE_JPEG = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
    0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
]);

test("detectImageMimeFromMagicBytes recognizes valid image signatures and rejects non-images", () => {
    assert.equal(detectImageMimeFromMagicBytes(SAMPLE_PNG), "image/png");
    assert.equal(detectImageMimeFromMagicBytes(SAMPLE_JPEG), "image/jpeg");
    assert.equal(
        detectImageMimeFromMagicBytes(Buffer.from("RIFF1234WEBPxxxx")),
        "image/webp"
    );
    assert.equal(
        detectImageMimeFromMagicBytes(Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00")),
        "image/gif"
    );
    assert.equal(
        detectImageMimeFromMagicBytes(Buffer.from("not an image file")),
        null
    );
});

test("buildCloudinarySignature signs alphabetically sorted params with SHA-1", () => {
    const sig = buildCloudinarySignature(
        { timestamp: "1700000000", folder: "krypt/avatars", public_id: "avatar_1" },
        "my_secret"
    );
    const expected = crypto
        .createHash("sha1")
        .update("folder=krypt/avatars&public_id=avatar_1&timestamp=1700000000my_secret")
        .digest("hex");
    assert.equal(sig, expected);
});

test("uploadAvatarToCloudinary rejects unconfigured credentials, invalid files, and oversized buffers", async () => {
    assert.equal(isCloudinaryConfigured({}), false);

    await assert.rejects(
        uploadAvatarToCloudinary({
            userId: "user-1",
            buffer: SAMPLE_PNG,
            cfg: {},
        }),
        (err) => err.statusCode === 503 && /Cloudinary is not configured/i.test(err.message)
    );

    const cfg = {
        cloudinaryCloudName: "demo-cloud",
        cloudinaryApiKey: "12345",
        cloudinaryApiSecret: "secret-abc",
        cloudinaryFolder: "krypt/avatars",
        avatarMaxBytes: 100,
    };

    await assert.rejects(
        uploadAvatarToCloudinary({
            userId: "user-1",
            buffer: Buffer.from("plain text fake image"),
            cfg,
        }),
        (err) => err.statusCode === 400
    );

    await assert.rejects(
        uploadAvatarToCloudinary({
            userId: "user-1",
            buffer: Buffer.alloc(150, 0x89),
            cfg,
        }),
        (err) => err.statusCode === 413
    );
});

test("uploadAvatarToCloudinary posts signed FormData and returns Cloudinary secure_url", async () => {
    let calledUrl = "";
    let calledForm = null;
    const cfg = {
        cloudinaryCloudName: "demo-cloud",
        cloudinaryApiKey: "12345",
        cloudinaryApiSecret: "secret-abc",
        cloudinaryFolder: "krypt/avatars",
        avatarMaxBytes: 5 * 1024 * 1024,
    };

    const result = await uploadAvatarToCloudinary({
        userId: "00000000-0000-4000-8000-000000000001",
        buffer: SAMPLE_PNG,
        cfg,
        fetchImpl: async (url, init) => {
            calledUrl = url;
            calledForm = init.body;
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    secure_url:
                        "https://res.cloudinary.com/demo-cloud/image/upload/v123/krypt/avatars/avatar_00000000-0000-4000-8000-000000000001.webp",
                    public_id:
                        "krypt/avatars/avatar_00000000-0000-4000-8000-000000000001",
                    width: 512,
                    height: 512,
                }),
            };
        },
    });

    assert.equal(calledUrl, "https://api.cloudinary.com/v1_1/demo-cloud/image/upload");
    assert.equal(calledForm.get("folder"), "krypt/avatars");
    assert.equal(calledForm.get("overwrite"), "true");
    assert.equal(
        calledForm.get("public_id"),
        "avatar_00000000-0000-4000-8000-000000000001"
    );
    assert.equal(
        calledForm.get("transformation"),
        "c_fill,g_face,w_512,h_512,q_auto,f_auto"
    );
    assert.match(result.url, /^https:\/\/res\.cloudinary\.com\/demo-cloud\//);

    const destroyed = await deleteAvatarFromCloudinary({
        userId: "00000000-0000-4000-8000-000000000001",
        cfg,
        fetchImpl: async (url) => {
            assert.equal(
                url,
                "https://api.cloudinary.com/v1_1/demo-cloud/image/destroy"
            );
            return { ok: true, status: 200 };
        },
    });
    assert.equal(destroyed, true);
});

test("logger redacts Cloudinary API secrets and keys", () => {
    const redacted = redactValue({
        cloudinaryApiSecret: "super-secret",
        cloudinaryApiKey: "99887766",
    });
    assert.equal(redacted.cloudinaryApiSecret, "[REDACTED]");
    assert.equal(redacted.cloudinaryApiKey, "[REDACTED]");
});
