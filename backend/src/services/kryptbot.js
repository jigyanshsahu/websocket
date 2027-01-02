import crypto from "crypto";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { logger } from "../logger.js";
import { createMessage, isBlockedBetween, isUuid } from "./chat.js";

export const KRYPTBOT_USER_ID = "00000000-0000-4000-8000-00000000b071";
export const KRYPTBOT_USERNAME = "kryptbot";
export const KRYPTBOT_NAME = "KryptBot";
export const KRYPTBOT_AVATAR = "🤖";
export const KRYPTBOT_BIO =
    "Your default AI assistant inside KRYPT, powered by Groq LLM.";
export const KRYPTBOT_WELCOME_TEXT =
    "Hey! I'm KryptBot 🤖 powered by Groq LLM. Ask me anything!";

export const MAX_KRYPTBOT_LINES = 5;
export const MAX_KRYPTBOT_TOKENS = 200;
export const MAX_KRYPTBOT_HISTORY_MESSAGES = 6;

const KRYPTBOT_SYSTEM_PROMPT =
    "You are KryptBot, the default AI assistant in the KRYPT messaging app. " +
    "Always refer to yourself as KryptBot when asked your name. " +
    "Keep every reply concise, direct, and at most 5 short lines long to minimize tokens—no filler or long paragraphs.";

/**
 * Clamp chatbot output to at most `maxLines` non-empty lines.
 */
export function enforceMaxLines(text, maxLines = MAX_KRYPTBOT_LINES) {
    const lines = String(text || "")
        .split(/\r?\n/)
        .map((line) => line.trimEnd())
        .filter((line) => line.trim().length > 0);
    return lines.slice(0, maxLines).join("\n").trim().slice(0, 1200);
}

export async function ensureKryptBotUser(db = prisma) {
    if (!config.kryptBotEnabled) return null;
    return db.user.upsert({
        where: { id: KRYPTBOT_USER_ID },
        create: {
            id: KRYPTBOT_USER_ID,
            name: KRYPTBOT_NAME,
            username: KRYPTBOT_USERNAME,
            bio: KRYPTBOT_BIO,
            avatar: KRYPTBOT_AVATAR,
            verifiedDevices: 1,
            passcodeLabel: "Groq LLM Bot",
        },
        update: {
            name: KRYPTBOT_NAME,
            bio: KRYPTBOT_BIO,
            avatar: KRYPTBOT_AVATAR,
        },
    });
}

export async function ensureDefaultKryptBotConversationForUser(
    userId,
    db = prisma
) {
    if (!config.kryptBotEnabled || !isUuid(userId) || userId === KRYPTBOT_USER_ID) {
        return null;
    }

    await ensureKryptBotUser(db);

    const blockStatus = await isBlockedBetween(userId, KRYPTBOT_USER_ID);
    if (blockStatus.anyBlocked) {
        return null;
    }

    await db.userContact.createMany({
        data: [
            { ownerId: userId, contactId: KRYPTBOT_USER_ID },
            { ownerId: KRYPTBOT_USER_ID, contactId: userId },
        ],
        skipDuplicates: true,
    });

    const directKey = [userId, KRYPTBOT_USER_ID].sort().join(":");
    const existing = await db.conversation.findUnique({
        where: { directKey },
        select: { id: true },
    });
    if (existing) {
        return existing.id;
    }

    const convId = crypto.randomUUID();
    const now = new Date();
    await db.$transaction(async (tx) => {
        await tx.conversation.create({
            data: {
                id: convId,
                directKey,
                isGroup: false,
                createdById: KRYPTBOT_USER_ID,
                createdAt: now,
                updatedAt: now,
            },
        });
        await tx.conversationParticipant.createMany({
            data: [
                {
                    conversationId: convId,
                    userId,
                    role: "member",
                    joinedAt: now,
                },
                {
                    conversationId: convId,
                    userId: KRYPTBOT_USER_ID,
                    role: "member",
                    joinedAt: now,
                },
            ],
            skipDuplicates: true,
        });
        await tx.message.create({
            data: {
                id: crypto.randomUUID(),
                conversationId: convId,
                senderId: KRYPTBOT_USER_ID,
                messageType: "text",
                body: KRYPTBOT_WELCOME_TEXT,
                status: "delivered",
                createdAt: now,
            },
        });
    });

    return convId;
}

const DEFAULT_GROQ_MODEL = "qwen/qwen3.8-27b";
const FALLBACK_GROQ_MODELS = ["qwen/qwen3.8-27b", "openai/gpt-oss-20b"];

export async function generateGroqReply({
    historyMessages = [],
    cfg = config,
    fetchImpl = fetch,
} = {}) {
    const apiKey = String(cfg.groqApiKey || "").trim();
    if (!apiKey) {
        return "Hi, I'm KryptBot! Add GROQ_API_KEY to the server .env file so I can answer using Groq LLM.";
    }

    const messages = [
        { role: "system", content: KRYPTBOT_SYSTEM_PROMPT },
        ...historyMessages
            .filter((m) => typeof m?.content === "string" && m.content.trim())
            .slice(-MAX_KRYPTBOT_HISTORY_MESSAGES)
            .map((m) => ({
                role: m.role === "assistant" ? "assistant" : "user",
                content: m.content.trim().slice(0, 1000),
            })),
    ];

    const primaryModel = String(cfg.groqModel || DEFAULT_GROQ_MODEL).trim() || DEFAULT_GROQ_MODEL;
    const candidateModels = Array.from(new Set([primaryModel, ...FALLBACK_GROQ_MODELS]));

    const controller =
        typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 20_000) : null;

    try {
        let lastStatus = 0;
        let lastErrMsg = "";

        for (const model of candidateModels) {
            const res = await fetchImpl(
                "https://api.groq.com/openai/v1/chat/completions",
                {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${apiKey}`,
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        model,
                        messages,
                        max_tokens: MAX_KRYPTBOT_TOKENS,
                        temperature: 0.5,
                    }),
                    signal: controller?.signal,
                }
            );

            const data = await res.json().catch(() => ({}));
            if (res.ok) {
                const content = data?.choices?.[0]?.message?.content;
                const clamped = enforceMaxLines(content, MAX_KRYPTBOT_LINES);
                if (clamped) {
                    return clamped;
                }
                continue;
            }

            lastStatus = res.status;
            lastErrMsg = data?.error?.message || `Groq API error (${res.status})`;
            logger.warn("Groq API call failed", { status: res.status, model, errMsg: lastErrMsg });

            if (res.status === 401 || res.status === 403) {
                return "KryptBot's Groq API key was rejected (401 Invalid API Key). Update GROQ_API_KEY in .env and restart the server.";
            }
            if (res.status === 429) {
                return "KryptBot is rate-limited by Groq right now. Please wait a few seconds and try again.";
            }

            // Try fallback chat models only when the configured model ID is unavailable.
            const modelUnavailable =
                res.status === 404 ||
                /does not exist|model_not_found|decommissioned/i.test(lastErrMsg);
            if (!modelUnavailable) {
                break;
            }
        }

        if (lastStatus === 404 || /does not exist|model_not_found/i.test(lastErrMsg)) {
            return `KryptBot's configured Groq model (${primaryModel}) was unavailable: ${lastErrMsg}`;
        }
        return "KryptBot couldn't reach Groq right now. Please try again in a moment.";
    } catch (err) {
        logger.warn("Groq API request errored", { err });
        return "KryptBot hit a network error while contacting Groq. Please try again.";
    } finally {
        if (timer) clearTimeout(timer);
    }
}

export async function maybeReplyAsKryptBot({
    conversationId,
    senderId,
    peerId,
    text,
    emitToUserFn,
    emitMessageFn,
    isUserOnlineFn = () => false,
    db = prisma,
    cfg = config,
    fetchImpl = fetch,
}) {
    if (
        !cfg.kryptBotEnabled ||
        peerId !== KRYPTBOT_USER_ID ||
        senderId === KRYPTBOT_USER_ID ||
        typeof text !== "string" ||
        !text.trim()
    ) {
        return null;
    }

    emitToUserFn?.(senderId, {
        type: "typing",
        conversationId,
        userId: KRYPTBOT_USER_ID,
        isTyping: true,
    });

    try {
        const recent = await db.message.findMany({
            where: { conversationId, deletedAt: null },
            orderBy: { createdAt: "desc" },
            take: MAX_KRYPTBOT_HISTORY_MESSAGES,
            select: { senderId: true, body: true },
        });

        const historyMessages = recent.reverse().map((row) => ({
            role: row.senderId === KRYPTBOT_USER_ID ? "assistant" : "user",
            content: row.body || "",
        }));

        const replyText = await generateGroqReply({
            historyMessages,
            cfg,
            fetchImpl,
        });

        const saved = await createMessage({
            conversationId,
            senderId: KRYPTBOT_USER_ID,
            text: replyText,
            recipientOnline: Boolean(isUserOnlineFn(senderId)),
        });

        if (saved?.row) {
            emitMessageFn?.({
                row: saved.row,
                senderId: KRYPTBOT_USER_ID,
                peerId: senderId,
                participantIds: saved.participantIds,
                isGroup: false,
            });
            return saved.row;
        }
        return null;
    } finally {
        emitToUserFn?.(senderId, {
            type: "typing",
            conversationId,
            userId: KRYPTBOT_USER_ID,
            isTyping: false,
        });
    }
}
