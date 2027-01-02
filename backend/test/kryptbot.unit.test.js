import test from "node:test";
import assert from "node:assert/strict";
import { redactValue } from "../src/logger.js";
import {
    enforceMaxLines,
    generateGroqReply,
    KRYPTBOT_USER_ID,
    MAX_KRYPTBOT_HISTORY_MESSAGES,
    MAX_KRYPTBOT_LINES,
    MAX_KRYPTBOT_TOKENS,
    maybeReplyAsKryptBot,
} from "../src/services/kryptbot.js";
import { isAuthUserOnline } from "../src/ws/presence.js";

test("generateGroqReply calls Groq Chat Completions API with KryptBot system prompt", async () => {
    let calledUrl = "";
    let calledInit = null;

    const reply = await generateGroqReply({
        historyMessages: [
            { role: "user", content: "What is your name?" },
        ],
        cfg: {
            groqApiKey: "gsk_test_key_123",
            groqModel: "llama-3.3-70b-versatile",
        },
        fetchImpl: async (url, init) => {
            calledUrl = url;
            calledInit = init;
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    choices: [{ message: { content: "I am KryptBot!" } }],
                }),
            };
        },
    });

    assert.equal(calledUrl, "https://api.groq.com/openai/v1/chat/completions");
    assert.equal(calledInit.method, "POST");
    assert.equal(calledInit.headers.Authorization, "Bearer gsk_test_key_123");
    const parsedBody = JSON.parse(calledInit.body);
    assert.equal(parsedBody.model, "llama-3.3-70b-versatile");
    assert.equal(parsedBody.messages[0].role, "system");
    assert.match(parsedBody.messages[0].content, /KryptBot/);
    assert.equal(parsedBody.messages[1].content, "What is your name?");
    assert.equal(reply, "I am KryptBot!");
});

test("generateGroqReply returns helpful fallback message when GROQ_API_KEY is unset", async () => {
    const reply = await generateGroqReply({
        historyMessages: [{ role: "user", content: "Hello" }],
        cfg: { groqApiKey: "" },
    });
    assert.match(reply, /KryptBot/i);
    assert.match(reply, /GROQ_API_KEY/);
});

test("maybeReplyAsKryptBot ignores non-bot peers and empty messages", async () => {
    const res1 = await maybeReplyAsKryptBot({
        conversationId: "00000000-0000-4000-8000-000000000010",
        senderId: "00000000-0000-4000-8000-000000000001",
        peerId: "00000000-0000-4000-8000-000000000002",
        text: "Hello human",
        cfg: { kryptBotEnabled: true, groqApiKey: "gsk_123" },
    });
    assert.equal(res1, null);

    const res2 = await maybeReplyAsKryptBot({
        conversationId: "00000000-0000-4000-8000-000000000010",
        senderId: "00000000-0000-4000-8000-000000000001",
        peerId: KRYPTBOT_USER_ID,
        text: "   ",
        cfg: { kryptBotEnabled: true, groqApiKey: "gsk_123" },
    });
    assert.equal(res2, null);
});

test("KryptBot is always marked online and logger redacts groqApiKey", () => {
    assert.equal(isAuthUserOnline(KRYPTBOT_USER_ID), true);
    const redacted = redactValue({ groqApiKey: "gsk_secret_123" });
    assert.equal(redacted.groqApiKey, "[REDACTED]");
});

test("generateGroqReply surfaces clear message when Groq rejects API key (401)", async () => {
    const reply = await generateGroqReply({
        historyMessages: [{ role: "user", content: "Hello" }],
        cfg: { groqApiKey: "gsk_bad_key" },
        fetchImpl: async () => ({
            ok: false,
            status: 401,
            json: async () => ({ error: { message: "Invalid API Key" } }),
        }),
    });
    assert.match(reply, /401 Invalid API Key/);
});

test("generateGroqReply falls back to supported Groq model when primary model returns 404", async () => {
    const attemptedModels = [];
    const reply = await generateGroqReply({
        historyMessages: [{ role: "user", content: "Hello" }],
        cfg: { groqApiKey: "gsk_live_key", groqModel: "deprecated-model" },
        fetchImpl: async (_url, init) => {
            const { model } = JSON.parse(init.body);
            attemptedModels.push(model);
            if (model === "deprecated-model") {
                return {
                    ok: false,
                    status: 404,
                    json: async () => ({ error: { message: "The model does not exist" } }),
                };
            }
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    choices: [{ message: { content: "Hi from fallback!" } }],
                }),
            };
        },
    });
    assert.deepEqual(attemptedModels, ["deprecated-model", "qwen/qwen3.8-27b"]);
    assert.equal(reply, "Hi from fallback!");
});

test("generateGroqReply caps response to 5 lines and limits input/output tokens", async () => {
    let sentBody = null;
    const historyMessages = Array.from({ length: 10 }, (_, idx) => ({
        role: idx % 2 === 0 ? "user" : "assistant",
        content: `msg-${idx}`,
    }));

    const reply = await generateGroqReply({
        historyMessages,
        cfg: { groqApiKey: "gsk_live_key", groqModel: "qwen/qwen3.8-27b" },
        fetchImpl: async (_url, init) => {
            sentBody = JSON.parse(init.body);
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    choices: [
                        {
                            message: {
                                content:
                                    "Line 1\n\nLine 2\nLine 3\nLine 4\nLine 5\nLine 6\nLine 7",
                            },
                        },
                    ],
                }),
            };
        },
    });

    assert.equal(sentBody.max_tokens, MAX_KRYPTBOT_TOKENS);
    assert.ok(sentBody.max_tokens <= 200);
    assert.match(sentBody.messages[0].content, /5 short lines/i);
    assert.equal(sentBody.messages.length, 1 + MAX_KRYPTBOT_HISTORY_MESSAGES);
    assert.equal(sentBody.messages[1].content, "msg-4");
    assert.equal(reply.split("\n").length, MAX_KRYPTBOT_LINES);
    assert.equal(reply, "Line 1\nLine 2\nLine 3\nLine 4\nLine 5");
    assert.equal(enforceMaxLines("A\nB\nC\nD\nE\nF", 5), "A\nB\nC\nD\nE");
});
