import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../src/db.js";
import {
    createGroupConversation,
    fetchGroupSenderKeysForDevice,
    publishGroupSenderKeys,
    removeOrLeaveGroupMember,
    updateGroupMemberRole,
} from "../src/services/groups.js";
import { createMessage } from "../src/services/chat.js";

const ALICE_ID = "11111111-1111-4111-8111-111111111111";
const BOB_ID = "22222222-2222-4222-8222-222222222222";
const CAROL_ID = "33333333-3333-4333-8333-333333333333";
const GROUP_ID = "44444444-4444-4444-8444-444444444444";
const ALICE_SESSION_ID = "55555555-5555-4555-8555-555555555555";
const BOB_SESSION_ID = "66666666-6666-4666-8666-666666666666";

function withPrismaMocks(patches, fn) {
    const originals = [];
    for (const [model, method, impl] of patches) {
        originals.push([model, method, prisma[model][method]]);
        prisma[model][method] = impl;
    }
    return Promise.resolve()
        .then(fn)
        .finally(() => {
            for (const [model, method, orig] of originals.reverse()) {
                prisma[model][method] = orig;
            }
        });
}

test("createGroupConversation validates title, connected contacts, and assigns creator admin role", async () => {
    const shortTitle = await createGroupConversation({
        creatorId: ALICE_ID,
        title: "A",
        memberIds: [BOB_ID],
    });
    assert.equal(shortTitle.status, 400);

    await withPrismaMocks(
        [
            [
                "user",
                "findMany",
                async () => [{ id: BOB_ID, name: "Bob", username: "bob" }],
            ],
            ["userContact", "findMany", async () => []],
            ["blockedUser", "findMany", async () => []],
        ],
        async () => {
            const notConnected = await createGroupConversation({
                creatorId: ALICE_ID,
                title: "Weekend Crew",
                memberIds: [BOB_ID],
            });
            assert.equal(notConnected.status, 403);
        }
    );

    let createdConvData = null;
    let createdParticipants = null;
    const origTx = prisma.$transaction;
    try {
        await withPrismaMocks(
            [
                [
                    "user",
                    "findMany",
                    async () => [
                        { id: BOB_ID, name: "Bob", username: "bob" },
                        { id: CAROL_ID, name: "Carol", username: "carol" },
                    ],
                ],
                [
                    "userContact",
                    "findMany",
                    async () => [{ contactId: BOB_ID }, { contactId: CAROL_ID }],
                ],
                ["blockedUser", "findMany", async () => []],
                ["user", "findUnique", async () => ({ id: ALICE_ID, name: "Alice" })],
                [
                    "conversationParticipant",
                    "findMany",
                    async () => [
                        {
                            conversationId: createdConvData?.id || GROUP_ID,
                            userId: ALICE_ID,
                            role: "admin",
                            clearedAt: null,
                            lastReadAt: new Date(),
                            conversation: {
                                id: createdConvData?.id || GROUP_ID,
                                isGroup: true,
                                title: "Weekend Crew",
                                description: "Trip planning",
                                avatar: "",
                                senderKeyEpoch: 1,
                                updatedAt: new Date(),
                                participants: [
                                    {
                                        userId: ALICE_ID,
                                        role: "admin",
                                        user: {
                                            id: ALICE_ID,
                                            name: "Alice",
                                            username: "alice",
                                            avatar: "",
                                        },
                                    },
                                    {
                                        userId: BOB_ID,
                                        role: "member",
                                        user: {
                                            id: BOB_ID,
                                            name: "Bob",
                                            username: "bob",
                                            avatar: "",
                                        },
                                    },
                                    {
                                        userId: CAROL_ID,
                                        role: "member",
                                        user: {
                                            id: CAROL_ID,
                                            name: "Carol",
                                            username: "carol",
                                            avatar: "",
                                        },
                                    },
                                ],
                                messages: [],
                            },
                        },
                    ],
                ],
                ["message", "findFirst", async () => null],
                ["message", "count", async () => 0],
            ],
            async () => {
                prisma.$transaction = async (cb) =>
                    cb({
                        conversation: {
                            create: async ({ data }) => {
                                createdConvData = data;
                                return data;
                            },
                        },
                        conversationParticipant: {
                            createMany: async ({ data }) => {
                                createdParticipants = data;
                                return { count: data.length };
                            },
                        },
                        message: {
                            create: async ({ data }) => ({
                                ...data,
                                sender: {
                                    id: ALICE_ID,
                                    name: "Alice",
                                    username: "alice",
                                    avatar: "",
                                },
                                replyTo: null,
                                reactions: [],
                            }),
                        },
                    });

                const created = await createGroupConversation({
                    creatorId: ALICE_ID,
                    title: "Weekend Crew",
                    description: "Trip planning",
                    memberIds: [BOB_ID, CAROL_ID],
                });

                assert.equal(created.error, undefined);
                assert.equal(createdConvData.isGroup, true);
                assert.equal(createdConvData.senderKeyEpoch, 1);
                assert.equal(createdParticipants.length, 3);
                assert.equal(
                    createdParticipants.find((p) => p.userId === ALICE_ID).role,
                    "admin"
                );
                assert.equal(created.systemMessageRow.messageType, "system");
                assert.equal(created.conversation.isGroup, true);
                assert.equal(created.conversation.memberCount, 3);
            }
        );
    } finally {
        prisma.$transaction = origTx;
    }
});

test("updateGroupMemberRole enforces admin permission", async () => {
    await withPrismaMocks(
        [
            [
                "conversationParticipant",
                "findUnique",
                async ({ where }) => {
                    if (where.conversationId_userId.userId === BOB_ID) {
                        return {
                            conversationId: GROUP_ID,
                            userId: BOB_ID,
                            role: "member",
                            conversation: {
                                isGroup: true,
                                participants: [{ userId: ALICE_ID }, { userId: BOB_ID }],
                            },
                        };
                    }
                    return {
                        conversationId: GROUP_ID,
                        userId: CAROL_ID,
                        role: "member",
                    };
                },
            ],
        ],
        async () => {
            const res = await updateGroupMemberRole({
                conversationId: GROUP_ID,
                actorId: BOB_ID,
                targetUserId: CAROL_ID,
                role: "admin",
            });
            assert.equal(res.status, 403);
        }
    );
});

test("removeOrLeaveGroupMember deletes target distributions, promotes next admin, and increments senderKeyEpoch", async () => {
    const origTx = prisma.$transaction;
    let deletedDistWhere = null;
    let promotedWhere = null;
    let epochIncremented = false;

    try {
        await withPrismaMocks(
            [
                [
                    "conversationParticipant",
                    "findUnique",
                    async ({ where }) => {
                        if (where.conversationId_userId.userId === ALICE_ID) {
                            return {
                                conversationId: GROUP_ID,
                                userId: ALICE_ID,
                                role: "admin",
                                user: { name: "Alice" },
                                conversation: {
                                    isGroup: true,
                                    participants: [
                                        {
                                            userId: ALICE_ID,
                                            role: "admin",
                                            user: { name: "Alice" },
                                        },
                                        {
                                            userId: BOB_ID,
                                            role: "member",
                                            user: { name: "Bob" },
                                        },
                                        {
                                            userId: CAROL_ID,
                                            role: "member",
                                            user: { name: "Carol" },
                                        },
                                    ],
                                },
                            };
                        }
                        return {
                            conversationId: GROUP_ID,
                            userId: ALICE_ID,
                            role: "admin",
                            user: { name: "Alice" },
                        };
                    },
                ],
            ],
            async () => {
                prisma.$transaction = async (cb) =>
                    cb({
                        conversationParticipant: {
                            delete: async () => ({}),
                            update: async ({ where, data }) => {
                                if (data.role === "admin") {
                                    promotedWhere = where;
                                }
                                return {};
                            },
                        },
                        groupSenderKeyDistribution: {
                            deleteMany: async ({ where }) => {
                                deletedDistWhere = where;
                                return { count: 2 };
                            },
                        },
                        conversation: {
                            update: async ({ data }) => {
                                if (data.senderKeyEpoch?.increment === 1) {
                                    epochIncremented = true;
                                }
                                return {};
                            },
                        },
                        message: {
                            create: async ({ data }) => ({
                                ...data,
                                sender: {
                                    id: ALICE_ID,
                                    name: "Alice",
                                    username: "alice",
                                    avatar: "",
                                },
                                replyTo: null,
                                reactions: [],
                            }),
                        },
                    });

                const res = await removeOrLeaveGroupMember({
                    conversationId: GROUP_ID,
                    actorId: ALICE_ID,
                    targetUserId: ALICE_ID,
                });

                assert.equal(res.deleted, false);
                assert.ok(deletedDistWhere);
                assert.equal(
                    promotedWhere.conversationId_userId.userId,
                    BOB_ID
                );
                assert.equal(epochIncremented, true);
                assert.equal(res.systemMessageRow.body, "Alice left the group");
            }
        );
    } finally {
        prisma.$transaction = origTx;
    }
});

test("publishGroupSenderKeys and fetchGroupSenderKeysForDevice filter non-members and return device envelopes", async () => {
    const upserted = [];
    await withPrismaMocks(
        [
            [
                "conversationParticipant",
                "findUnique",
                async () => ({
                    conversationId: GROUP_ID,
                    userId: ALICE_ID,
                    conversation: {
                        isGroup: true,
                        senderKeyEpoch: 2,
                        participants: [{ userId: ALICE_ID }, { userId: BOB_ID }],
                    },
                }),
            ],
            [
                "groupSenderKeyDistribution",
                "upsert",
                async ({ create }) => {
                    upserted.push(create);
                    return create;
                },
            ],
            [
                "groupSenderKeyDistribution",
                "findMany",
                async () => [
                    {
                        id: "dist-1",
                        conversationId: GROUP_ID,
                        senderUserId: ALICE_ID,
                        senderSessionId: ALICE_SESSION_ID,
                        recipientSessionId: BOB_SESSION_ID,
                        epoch: 2,
                        keyId: 7,
                        envelopeJson: { v: 2, ciphertext: "abc", nonce: "xyz" },
                        createdAt: new Date("2026-12-29T00:00:00Z"),
                    },
                ],
            ],
        ],
        async () => {
            const pub = await publishGroupSenderKeys({
                conversationId: GROUP_ID,
                senderUserId: ALICE_ID,
                senderSessionId: ALICE_SESSION_ID,
                epoch: 2,
                keyId: 7,
                distributions: [
                    {
                        recipientUserId: BOB_ID,
                        recipientSessionId: BOB_SESSION_ID,
                        envelope: { v: 2, ciphertext: "abc", nonce: "xyz" },
                    },
                    {
                        recipientUserId: CAROL_ID, // not a group member anymore
                        recipientSessionId: BOB_SESSION_ID,
                        envelope: { v: 2, ciphertext: "nope", nonce: "nope" },
                    },
                ],
            });
            assert.equal(pub.ok, true);
            assert.equal(pub.stored, 1);
            assert.equal(upserted.length, 1);

            const fetched = await fetchGroupSenderKeysForDevice({
                conversationId: GROUP_ID,
                userId: BOB_ID,
                sessionId: BOB_SESSION_ID,
            });
            assert.equal(fetched.epoch, 2);
            assert.equal(fetched.distributions.length, 1);
            assert.equal(fetched.distributions[0].keyId, 7);
        }
    );
});

test("createMessage accepts Sender Key encrypted group messages without keyEnvelopes", async () => {
    const origTx = prisma.$transaction;
    try {
        await withPrismaMocks(
            [
                [
                    "conversation",
                    "findUnique",
                    async () => ({
                        isGroup: true,
                        title: "Weekend Crew",
                        senderKeyEpoch: 1,
                        participants: [
                            { userId: ALICE_ID, role: "admin" },
                            { userId: BOB_ID, role: "member" },
                            { userId: CAROL_ID, role: "member" },
                        ],
                    }),
                ],
                ["message", "findFirst", async () => null],
            ],
            async () => {
                prisma.$transaction = async (cb) =>
                    cb({
                        message: {
                            create: async ({ data }) => ({
                                ...data,
                                createdAt: new Date(),
                                editedAt: null,
                                deletedAt: null,
                                sender: {
                                    id: ALICE_ID,
                                    name: "Alice",
                                    username: "alice",
                                    avatar: "",
                                },
                                replyTo: null,
                                reactions: [],
                            }),
                        },
                        conversation: { update: async () => ({}) },
                        conversationParticipant: { update: async () => ({}) },
                    });

                const res = await createMessage({
                    conversationId: GROUP_ID,
                    senderId: ALICE_ID,
                    ciphertext: "c2VuZGVyS2V5Q2lwaGVy",
                    nonce: "bm9uY2UxMjM=",
                    senderDeviceId: ALICE_SESSION_ID,
                    senderKeyId: 12,
                    senderChainIter: 0,
                    senderSignature: "sigBase64==",
                });
                assert.equal(res.error, undefined);
                assert.equal(res.isGroup, true);
                assert.equal(res.row.senderKeyId, 12);
                assert.equal(res.row.senderChainIter, 0);
                assert.equal(res.participantIds.length, 3);
            }
        );
    } finally {
        prisma.$transaction = origTx;
    }
});
