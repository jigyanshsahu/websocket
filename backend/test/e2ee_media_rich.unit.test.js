import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import {
    createPresignedUpload,
    isSafeObjectKey,
    readLocalEncryptedBlob,
    saveLocalEncryptedBlob,
} from "../src/services/media.js";
import { registerDeviceKey, upsertKeyBackup } from "../src/services/keys.js";
import {
    deleteMessage,
    editMessage,
    toggleMessageReaction,
} from "../src/services/chat.js";

test("media presign upload enforces size cap and local encrypted blob round-trip works", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "krypt-media-"));
    try {
        const cfg = {
            s3Endpoint: "",
            s3AccessKey: "",
            s3SecretKey: "",
            s3Bucket: "krypt-media",
            mediaMaxBytes: 1024,
            mediaLocalDir: tmpDir,
        };

        const tooBig = await createPresignedUpload({
            userId: "00000000-0000-4000-8000-000000000001",
            sizeBytes: 2048,
            cfg,
        });
        assert.equal(tooBig.status, 413);

        const upload = await createPresignedUpload({
            userId: "00000000-0000-4000-8000-000000000001",
            sizeBytes: 128,
            mimeType: "image/png",
            cfg,
        });
        assert.equal(upload.storage, "local");
        assert.equal(isSafeObjectKey(upload.objectKey), true);
        assert.equal(isSafeObjectKey("../etc/passwd"), false);

        const token = new URL(`http://localhost${upload.uploadPath}`).searchParams.get(
            "token"
        );
        const payload = Buffer.from("encrypted-binary-blob");
        const saved = await saveLocalEncryptedBlob(token, payload, cfg);
        assert.equal(saved.ok, true);
        assert.equal(saved.bytes, payload.length);
    } finally {
        await fs.rm(tmpDir, { recursive: true, force: true });
    }
});

test("S3 presign upload generates signed MinIO/S3 PUT URL when S3 env is configured", async () => {
    const upload = await createPresignedUpload({
        userId: "00000000-0000-4000-8000-000000000001",
        sizeBytes: 512,
        mimeType: "application/pdf",
        cfg: {
            s3Endpoint: "http://minio:9000",
            s3PublicEndpoint: "http://localhost:9000",
            s3Bucket: "krypt-media",
            s3Region: "us-east-1",
            s3AccessKey: "krypt_minio",
            s3SecretKey: "krypt_minio_secret",
            mediaMaxBytes: 25 * 1024 * 1024,
        },
    });
    assert.equal(upload.storage, "s3");
    assert.match(upload.uploadUrl, /^http:\/\/localhost:9000\/krypt-media\/attachments\//);
    assert.match(upload.uploadUrl, /X-Amz-Signature=/);
});

test("readLocalEncryptedBlob rejects invalid tokens", async () => {
    const res = await readLocalEncryptedBlob("bad-token");
    assert.equal(res.status, 401);
});

test("E2EE key/backup and rich message validators reject malformed inputs", async () => {
    const badKey = await registerDeviceKey({
        userId: "00000000-0000-4000-8000-000000000001",
        sessionId: "00000000-0000-4000-8000-000000000002",
        publicKey: "short",
    });
    assert.equal(badKey.status, 400);

    const badBackup = await upsertKeyBackup(
        "00000000-0000-4000-8000-000000000001",
        { encryptedPrivateKeys: "", kdfSalt: "", kdfParams: null }
    );
    assert.equal(badBackup.status, 400);

    const badEdit = await editMessage({
        conversationId: "not-a-uuid",
        messageId: "not-a-uuid",
        userId: "00000000-0000-4000-8000-000000000001",
        text: "hello",
    });
    assert.equal(badEdit.status, 400);

    const badDelete = await deleteMessage({
        conversationId: "not-a-uuid",
        messageId: "not-a-uuid",
        userId: "00000000-0000-4000-8000-000000000001",
    });
    assert.equal(badDelete.status, 400);

    const badReaction = await toggleMessageReaction({
        conversationId: "00000000-0000-4000-8000-000000000001",
        messageId: "00000000-0000-4000-8000-000000000002",
        userId: "00000000-0000-4000-8000-000000000003",
        emoji: "",
    });
    assert.equal(badReaction.status, 400);
});
