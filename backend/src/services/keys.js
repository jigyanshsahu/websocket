import crypto from "crypto";
import { prisma } from "../db.js";
import { isBlockedBetween, isUuid } from "./chat.js";

const VALID_ALGORITHMS = new Set(["x25519"]);

export async function registerDeviceKey({
    userId,
    sessionId,
    publicKey,
    keyAlgorithm = "x25519",
}) {
    if (!isUuid(userId) || !isUuid(sessionId)) {
        return { error: "Invalid user or session", status: 400 };
    }
    const cleanPub = typeof publicKey === "string" ? publicKey.trim() : "";
    if (!cleanPub || cleanPub.length < 32 || cleanPub.length > 512) {
        return { error: "Invalid public key", status: 400 };
    }
    if (!VALID_ALGORITHMS.has(keyAlgorithm)) {
        return { error: "Unsupported key algorithm", status: 400 };
    }

    const session = await prisma.userSession.findFirst({
        where: { id: sessionId, userId, revokedAt: null },
        select: { id: true },
    });
    if (!session) {
        return { error: "Active session not found", status: 404 };
    }

    const record = await prisma.deviceKey.upsert({
        where: { sessionId },
        create: {
            id: crypto.randomUUID(),
            userId,
            sessionId,
            publicKey: cleanPub,
            keyAlgorithm,
        },
        update: {
            publicKey: cleanPub,
            keyAlgorithm,
            revokedAt: null,
        },
    });

    return {
        deviceKey: {
            id: record.id,
            userId: record.userId,
            sessionId: record.sessionId,
            publicKey: record.publicKey,
            keyAlgorithm: record.keyAlgorithm,
            createdAt: record.createdAt.toISOString(),
        },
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
            keyAlgorithm: true,
            createdAt: true,
        },
        orderBy: { createdAt: "desc" },
    });

    return {
        deviceKeys: keys.map((k) => ({
            ...k,
            createdAt: k.createdAt.toISOString(),
        })),
    };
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
