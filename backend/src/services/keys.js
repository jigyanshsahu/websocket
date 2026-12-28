import crypto from "crypto";
import { prisma } from "../db.js";
import { isBlockedBetween, isUuid } from "./chat.js";

const VALID_ALGORITHMS = new Set(["x25519"]);

function cleanKeyString(val, minLen = 32, maxLen = 512) {
    const clean = typeof val === "string" ? val.trim() : "";
    if (!clean || clean.length < minLen || clean.length > maxLen) return null;
    return clean;
}

function validateSignedPreKey(spk) {
    if (!spk || typeof spk !== "object") return null;
    const keyId = Number(spk.keyId);
    const publicKey = cleanKeyString(spk.publicKey);
    const signature = cleanKeyString(spk.signature, 32, 1024);
    if (!Number.isInteger(keyId) || keyId < 0 || !publicKey || !signature) {
        return null;
    }
    return { keyId, publicKey, signature };
}

function validateOneTimePreKeys(list) {
    if (!Array.isArray(list)) return null;
    if (list.length > 100) return null;
    const cleaned = [];
    const seen = new Set();
    for (const item of list) {
        if (!item || typeof item !== "object") return null;
        const keyId = Number(item.keyId);
        const publicKey = cleanKeyString(item.publicKey);
        if (!Number.isInteger(keyId) || keyId < 0 || !publicKey) return null;
        if (seen.has(keyId)) continue;
        seen.add(keyId);
        cleaned.push({ keyId, publicKey });
    }
    return cleaned;
}

export async function registerDeviceKey({
    userId,
    sessionId,
    publicKey,
    identitySignKey = null,
    signedPreKey = null,
    oneTimePreKeys = null,
    keyAlgorithm = "x25519",
}) {
    if (!isUuid(userId) || !isUuid(sessionId)) {
        return { error: "Invalid user or session", status: 400 };
    }
    const cleanPub = cleanKeyString(publicKey);
    if (!cleanPub) {
        return { error: "Invalid public key", status: 400 };
    }
    if (!VALID_ALGORITHMS.has(keyAlgorithm)) {
        return { error: "Unsupported key algorithm", status: 400 };
    }

    const cleanSignKey =
        identitySignKey !== null && identitySignKey !== undefined
            ? cleanKeyString(identitySignKey)
            : null;
    if (
        identitySignKey !== null &&
        identitySignKey !== undefined &&
        !cleanSignKey
    ) {
        return { error: "Invalid identity signing key", status: 400 };
    }

    const cleanSpk =
        signedPreKey !== null && signedPreKey !== undefined
            ? validateSignedPreKey(signedPreKey)
            : null;
    if (signedPreKey !== null && signedPreKey !== undefined && !cleanSpk) {
        return { error: "Invalid signed prekey", status: 400 };
    }

    const cleanOpks =
        oneTimePreKeys !== null && oneTimePreKeys !== undefined
            ? validateOneTimePreKeys(oneTimePreKeys)
            : null;
    if (
        oneTimePreKeys !== null &&
        oneTimePreKeys !== undefined &&
        !cleanOpks
    ) {
        return { error: "Invalid one-time prekeys batch", status: 400 };
    }

    const session = await prisma.userSession.findFirst({
        where: { id: sessionId, userId, revokedAt: null },
        select: { id: true },
    });
    if (!session) {
        return { error: "Active session not found", status: 404 };
    }

    const preKeyUpdate = {
        ...(cleanSignKey ? { identitySignKey: cleanSignKey } : {}),
        ...(cleanSpk
            ? {
                  signedPreKeyId: cleanSpk.keyId,
                  signedPreKeyPub: cleanSpk.publicKey,
                  signedPreKeySig: cleanSpk.signature,
                  preKeysUpdatedAt: new Date(),
              }
            : {}),
    };

    const record = await prisma.deviceKey.upsert({
        where: { sessionId },
        create: {
            id: crypto.randomUUID(),
            userId,
            sessionId,
            publicKey: cleanPub,
            keyAlgorithm,
            ...preKeyUpdate,
        },
        update: {
            publicKey: cleanPub,
            keyAlgorithm,
            revokedAt: null,
            ...preKeyUpdate,
        },
    });

    if (cleanOpks && cleanOpks.length > 0) {
        await prisma.oneTimePreKey.createMany({
            data: cleanOpks.map((item) => ({
                id: crypto.randomUUID(),
                deviceKeyId: record.id,
                keyId: item.keyId,
                publicKey: item.publicKey,
            })),
            skipDuplicates: true,
        });
    }

    return {
        deviceKey: {
            id: record.id,
            userId: record.userId,
            sessionId: record.sessionId,
            publicKey: record.publicKey,
            identitySignKey: record.identitySignKey || undefined,
            signedPreKeyId: record.signedPreKeyId ?? undefined,
            signedPreKeyPub: record.signedPreKeyPub || undefined,
            signedPreKeySig: record.signedPreKeySig || undefined,
            keyAlgorithm: record.keyAlgorithm,
            createdAt: record.createdAt.toISOString(),
        },
    };
}

export async function uploadPreKeyBundle({
    userId,
    sessionId,
    identitySignKey = null,
    signedPreKey = null,
    oneTimePreKeys = [],
}) {
    if (!isUuid(userId) || !isUuid(sessionId)) {
        return { error: "Invalid user or session", status: 400 };
    }

    const deviceKey = await prisma.deviceKey.findFirst({
        where: {
            userId,
            sessionId,
            revokedAt: null,
            session: { revokedAt: null },
        },
    });
    if (!deviceKey) {
        return { error: "Device identity key not registered", status: 404 };
    }

    const cleanSignKey =
        identitySignKey !== null && identitySignKey !== undefined
            ? cleanKeyString(identitySignKey)
            : null;
    if (
        identitySignKey !== null &&
        identitySignKey !== undefined &&
        !cleanSignKey
    ) {
        return { error: "Invalid identity signing key", status: 400 };
    }

    const cleanSpk =
        signedPreKey !== null && signedPreKey !== undefined
            ? validateSignedPreKey(signedPreKey)
            : null;
    if (signedPreKey !== null && signedPreKey !== undefined && !cleanSpk) {
        return { error: "Invalid signed prekey", status: 400 };
    }

    const cleanOpks = validateOneTimePreKeys(oneTimePreKeys || []);
    if (!cleanOpks) {
        return { error: "Invalid one-time prekeys batch", status: 400 };
    }

    if (cleanSignKey || cleanSpk) {
        await prisma.deviceKey.update({
            where: { id: deviceKey.id },
            data: {
                ...(cleanSignKey ? { identitySignKey: cleanSignKey } : {}),
                ...(cleanSpk
                    ? {
                          signedPreKeyId: cleanSpk.keyId,
                          signedPreKeyPub: cleanSpk.publicKey,
                          signedPreKeySig: cleanSpk.signature,
                          preKeysUpdatedAt: new Date(),
                      }
                    : {}),
            },
        });
    }

    if (cleanOpks.length > 0) {
        await prisma.oneTimePreKey.createMany({
            data: cleanOpks.map((item) => ({
                id: crypto.randomUUID(),
                deviceKeyId: deviceKey.id,
                keyId: item.keyId,
                publicKey: item.publicKey,
            })),
            skipDuplicates: true,
        });
    }

    const availableOneTimePreKeys = await prisma.oneTimePreKey.count({
        where: { deviceKeyId: deviceKey.id, usedAt: null },
    });

    return { ok: true, availableOneTimePreKeys };
}

export async function getAvailablePreKeyCount(userId, sessionId) {
    if (!isUuid(userId) || !isUuid(sessionId)) {
        return { error: "Invalid user or session", status: 400 };
    }
    const deviceKey = await prisma.deviceKey.findFirst({
        where: {
            userId,
            sessionId,
            revokedAt: null,
            session: { revokedAt: null },
        },
        select: { id: true, signedPreKeyId: true },
    });
    if (!deviceKey) {
        return { availableCount: 0, hasSignedPreKey: false };
    }
    const availableCount = await prisma.oneTimePreKey.count({
        where: { deviceKeyId: deviceKey.id, usedAt: null },
    });
    return {
        availableCount,
        hasSignedPreKey: Number.isInteger(deviceKey.signedPreKeyId),
    };
}

export async function listActiveUserDeviceKeys(requesterId, targetUserId) {
    if (!isUuid(targetUserId)) {
        return { error: "Invalid user id", status: 400 };
    }

    if (requesterId !== targetUserId) {
        const blockStatus = await isBlockedBetween(requesterId, targetUserId);
        if (blockStatus.anyBlocked) {
            return { error: "Keys unavailable", status: 403 };
        }
        const [myContact, theirContact] = await Promise.all([
            prisma.userContact.findUnique({
                where: {
                    ownerId_contactId: {
                        ownerId: requesterId,
                        contactId: targetUserId,
                    },
                },
                select: { ownerId: true },
            }),
            prisma.userContact.findUnique({
                where: {
                    ownerId_contactId: {
                        ownerId: targetUserId,
                        contactId: requesterId,
                    },
                },
                select: { ownerId: true },
            }),
        ]);
        if (!myContact || !theirContact) {
            return {
                error: "Connect with this user before fetching encryption keys",
                status: 403,
            };
        }
    }

    const keys = await prisma.deviceKey.findMany({
        where: {
            userId: targetUserId,
            revokedAt: null,
            session: { revokedAt: null },
        },
        select: {
            id: true,
            userId: true,
            sessionId: true,
            publicKey: true,
            identitySignKey: true,
            signedPreKeyId: true,
            signedPreKeyPub: true,
            signedPreKeySig: true,
            keyAlgorithm: true,
            createdAt: true,
        },
        orderBy: { createdAt: "desc" },
    });

    return {
        deviceKeys: keys.map((k) => ({
            id: k.id,
            userId: k.userId,
            sessionId: k.sessionId,
            publicKey: k.publicKey,
            identitySignKey: k.identitySignKey || undefined,
            signedPreKeyId: k.signedPreKeyId ?? undefined,
            signedPreKeyPub: k.signedPreKeyPub || undefined,
            signedPreKeySig: k.signedPreKeySig || undefined,
            keyAlgorithm: k.keyAlgorithm,
            createdAt: k.createdAt.toISOString(),
        })),
    };
}

export async function fetchPreKeyBundlesForUser(requesterId, targetUserId) {
    const base = await listActiveUserDeviceKeys(requesterId, targetUserId);
    if (base.error) return base;

    const bundles = await prisma.$transaction(async (tx) => {
        const out = [];
        for (const dev of base.deviceKeys) {
            let oneTimePreKey = null;
            if (dev.signedPreKeyPub && dev.signedPreKeySig && dev.identitySignKey) {
                const candidate = await tx.oneTimePreKey.findFirst({
                    where: { deviceKeyId: dev.id, usedAt: null },
                    orderBy: { keyId: "asc" },
                });
                if (candidate) {
                    const claimed = await tx.oneTimePreKey.updateMany({
                        where: { id: candidate.id, usedAt: null },
                        data: { usedAt: new Date() },
                    });
                    if (claimed.count > 0) {
                        oneTimePreKey = {
                            keyId: candidate.keyId,
                            publicKey: candidate.publicKey,
                        };
                    }
                }
            }

            out.push({
                deviceKeyId: dev.id,
                userId: dev.userId,
                sessionId: dev.sessionId,
                identityKey: dev.publicKey,
                identitySignKey: dev.identitySignKey || null,
                signedPreKey:
                    dev.signedPreKeyPub &&
                    dev.signedPreKeySig &&
                    Number.isInteger(dev.signedPreKeyId)
                        ? {
                              keyId: dev.signedPreKeyId,
                              publicKey: dev.signedPreKeyPub,
                              signature: dev.signedPreKeySig,
                          }
                        : null,
                oneTimePreKey,
            });
        }
        return out;
    });

    return { bundles };
}

export async function upsertKeyBackup(
    userId,
    { encryptedPrivateKeys, kdfSalt, kdfParams, version = 1 }
) {
    if (
        typeof encryptedPrivateKeys !== "string" ||
        !encryptedPrivateKeys.trim() ||
        encryptedPrivateKeys.length > 65_536
    ) {
        return { error: "Invalid encrypted backup payload", status: 400 };
    }
    if (
        typeof kdfSalt !== "string" ||
        !kdfSalt.trim() ||
        kdfSalt.length > 256
    ) {
        return { error: "Invalid KDF salt", status: 400 };
    }
    if (!kdfParams || typeof kdfParams !== "object") {
        return { error: "Invalid KDF parameters", status: 400 };
    }

    const record = await prisma.keyBackup.upsert({
        where: { userId },
        create: {
            userId,
            encryptedPrivateKeys: encryptedPrivateKeys.trim(),
            kdfSalt: kdfSalt.trim(),
            kdfParams,
            version: Number(version) || 1,
        },
        update: {
            encryptedPrivateKeys: encryptedPrivateKeys.trim(),
            kdfSalt: kdfSalt.trim(),
            kdfParams,
            version: Number(version) || 1,
            updatedAt: new Date(),
        },
    });

    return {
        backup: {
            userId: record.userId,
            encryptedPrivateKeys: record.encryptedPrivateKeys,
            kdfSalt: record.kdfSalt,
            kdfParams: record.kdfParams,
            version: record.version,
            updatedAt: record.updatedAt.toISOString(),
        },
    };
}

export async function getKeyBackup(userId) {
    const record = await prisma.keyBackup.findUnique({
        where: { userId },
    });
    if (!record) return null;
    return {
        userId: record.userId,
        encryptedPrivateKeys: record.encryptedPrivateKeys,
        kdfSalt: record.kdfSalt,
        kdfParams: record.kdfParams,
        version: record.version,
        updatedAt: record.updatedAt.toISOString(),
    };
}
