import test from "node:test";
import assert from "node:assert/strict";
import { redactValue } from "../src/logger.js";
import {
    generateGroqReply,
    KRYPTBOT_USER_ID,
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
