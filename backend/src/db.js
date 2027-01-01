import pg from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { config } from "./config.js";
import { logger } from "./logger.js";

const { Pool } = pg;

export const pool = new Pool({
    connectionString: config.databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
});

pool.on("error", (err) => {
    logger.error("Unexpected PostgreSQL pool error", { err });
});

const adapter = new PrismaPg(pool);
export const prisma = new PrismaClient({ adapter });

export async function pingDb() {
    await prisma.$queryRaw`SELECT 1`;
}

export async function seedDemoData() {
    const seededUsers = [
        {
            id: "00000000-0000-4000-8000-000000000001",
            phone: "+15550192834",
            name: "Clara Vance",
            username: "claravance",
            bio: "Bookbinder & typographer. Quietly reading in Lisbon.",
            avatar: "",
            verifiedDevices: 2,
            passcodeLabel: "Face ID & 6-digit PIN",
        },
        {
            id: "00000000-0000-4000-8000-000000000002",
            phone: "+15550148821",
            name: "Elena Rostova",
            username: "elena.v",
            bio: "Editorial director & film photographer.",
            avatar: "",
            verifiedDevices: 1,
            passcodeLabel: "6-digit PIN",
        },
        {
            id: "00000000-0000-4000-8000-000000000003",
            phone: "+15550190003",
            name: "Sora Takahashi",
            username: "sorat",
            bio: "Type designer & ceramicist.",
            avatar: "",
            verifiedDevices: 1,
            passcodeLabel: "6-digit PIN",
        },
    ];

    await prisma.user.createMany({
        data: seededUsers,
        skipDuplicates: true,
    });

    const convCount = await prisma.conversation.count();
    if (convCount === 0) {
        const claraId = "00000000-0000-4000-8000-000000000001";
        const elenaId = "00000000-0000-4000-8000-000000000002";
        const convId = "10000000-0000-4000-8000-000000000001";
        const directKey = [claraId, elenaId].sort().join("::");
        const now = Date.now();

        await prisma.$transaction([
            prisma.conversation.createMany({
                data: [{ id: convId, directKey }],
                skipDuplicates: true,
            }),
            prisma.conversationParticipant.createMany({
                data: [
                    {
                        conversationId: convId,
                        userId: claraId,
                        lastReadAt: new Date(now - 10 * 60 * 1000),
                    },
                    {
                        conversationId: convId,
                        userId: elenaId,
                        lastReadAt: new Date(now),
                    },
                ],
                skipDuplicates: true,
            }),
            prisma.message.createMany({
                data: [
                    {
                        id: "20000000-0000-4000-8000-000000000001",
                        conversationId: convId,
                        senderId: elenaId,
                        body: "Good morning! Ready to test real-time KRYPT messaging?",
                        status: "delivered",
                        createdAt: new Date(now - 2 * 60 * 1000),
                    },
                ],
                skipDuplicates: true,
            }),
        ]);
    }

    const starterConv = await prisma.conversation.findUnique({
        where: { id: "10000000-0000-4000-8000-000000000001" },
        select: { id: true },
    });
    if (starterConv) {
        await prisma.userContact.createMany({
            data: [
                {
                    ownerId: "00000000-0000-4000-8000-000000000001",
                    contactId: "00000000-0000-4000-8000-000000000002",
                },
                {
                    ownerId: "00000000-0000-4000-8000-000000000002",
                    contactId: "00000000-0000-4000-8000-000000000001",
                },
            ],
            skipDuplicates: true,
        });
    }
}

export async function initDb({ seed = config.seedDemoData } = {}) {
    await pingDb();
    if (config.kryptBotEnabled) {
        const { ensureKryptBotUser } = await import("./services/kryptbot.js");
        await ensureKryptBotUser();
    }
    if (seed) {
        await seedDemoData();
        logger.info("Demo seed data ensured");
    }
}

export async function closeDb() {
    await prisma.$disconnect();
    await pool.end();
}
