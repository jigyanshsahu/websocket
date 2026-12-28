import test from "node:test";
import assert from "node:assert/strict";
import {
    fetchPreKeyBundlesForUser,
    registerDeviceKey,
    uploadPreKeyBundle,
} from "../src/services/keys.js";
import { prisma } from "../src/db.js";

test("registerDeviceKey rejects malformed signed prekey or oneTimePreKeys batch", async () => {
    const userId = "11111111-1111-4111-8111-111111111111";
    const sessionId = "22222222-2222-4222-8222-222222222222";
    const validPub = "A".repeat(44);

    const badSpk = await registerDeviceKey({
        userId,
        sessionId,
        publicKey: validPub,
        signedPreKey: { keyId: -1, publicKey: validPub, signature: "S".repeat(64) },
    });
    assert.equal(badSpk.status, 400);

    const badBatch = await registerDeviceKey({
        userId,
        sessionId,
        publicKey: validPub,
        oneTimePreKeys: [{ keyId: 1, publicKey: "short" }],
    });
    assert.equal(badBatch.status, 400);
});

test("uploadPreKeyBundle rejects when device key is missing and fetchPreKeyBundlesForUser claims OPK atomically", async () => {
    const aliceId = "11111111-1111-4111-8111-111111111111";
    const bobId = "33333333-3333-4333-8333-333333333333";
    const bobSessionId = "44444444-4444-4444-8444-444444444444";

    const origFindFirstDev = prisma.deviceKey.findFirst;
    const origFindManyDev = prisma.deviceKey.findMany;
    const origFindManyBlocked = prisma.blockedUser.findMany;
    const origFindContact = prisma.userContact.findUnique;
    const origTx = prisma.$transaction;

    prisma.deviceKey.findFirst = async () => null;
    const missing = await uploadPreKeyBundle({
        userId: aliceId,
        sessionId: bobSessionId,
        oneTimePreKeys: [],
    });
    assert.equal(missing.status, 404);

    prisma.blockedUser.findMany = async () => [];
    prisma.userContact.findUnique = async () => ({ ownerId: aliceId });
    prisma.deviceKey.findMany = async () => [
        {
            id: "dev-bob-1",
            userId: bobId,
            sessionId: bobSessionId,
            publicKey: "B".repeat(44),
            identitySignKey: "S".repeat(44),
            signedPreKeyId: 1,
            signedPreKeyPub: "P".repeat(44),
            signedPreKeySig: "G".repeat(88),
            keyAlgorithm: "x25519",
            createdAt: new Date("2026-12-28T00:00:00Z"),
        },
    ];

    let claimedIds = [];
    prisma.$transaction = async (fn) => {
        const tx = {
            oneTimePreKey: {
                findFirst: async () => ({
                    id: "opk-row-1",
                    keyId: 7,
                    publicKey: "O".repeat(44),
                }),
                updateMany: async (args) => {
                    claimedIds.push(args.where.id);
                    return { count: 1 };
                },
            },
        };
        return fn(tx);
    };

    try {
        const res = await fetchPreKeyBundlesForUser(aliceId, bobId);
        assert.equal(res.bundles.length, 1);
        assert.equal(res.bundles[0].signedPreKey.keyId, 1);
        assert.equal(res.bundles[0].oneTimePreKey.keyId, 7);
        assert.deepEqual(claimedIds, ["opk-row-1"]);
    } finally {
        prisma.deviceKey.findFirst = origFindFirstDev;
        prisma.deviceKey.findMany = origFindManyDev;
        prisma.blockedUser.findMany = origFindManyBlocked;
        prisma.userContact.findUnique = origFindContact;
        prisma.$transaction = origTx;
    }
});
