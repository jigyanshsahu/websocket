import crypto from "crypto";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { logger, maskEmail, maskPhone } from "../logger.js";
import {
    createResendOtpProvider,
    createSmtpOtpProvider,
    resolveSmtpSettings,
} from "./email.js";

const MAX_OTP_ATTEMPTS = 5;

export function hashOtp(phone, code, secret = config.authSecret) {
    return crypto
        .createHmac("sha256", secret)
        .update(`${phone}:${code}`)
        .digest("hex");
}

export function generateOtpCode(isProd = config.isProduction, devCode = config.devOtpCode) {
    if (!isProd && devCode) {
        return String(devCode);
    }
    return String(crypto.randomInt(100_000, 1_000_000));
}

export function createTwilioOtpProvider({
    accountSid = config.twilioAccountSid,
    authToken = config.twilioAuthToken,
    fromNumber = config.twilioFromNumber,
    fetchImpl = fetch,
} = {}) {
    return {
        name: "twilio",
        async sendOtp(phone, code) {
            if (!accountSid || !authToken || !fromNumber) {
                throw new Error("Twilio SMS credentials are not configured");
            }
            const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
                accountSid
            )}/Messages.json`;
            const auth = Buffer.from(`${accountSid}:${authToken}`).toString(
                "base64"
            );
            const body = new URLSearchParams({
                To: phone,
                From: fromNumber,
                Body: `Your KRYPT verification code is ${code}. It expires in ${Math.floor(
                    config.otpTtlMs / 60_000
                )} minutes.`,
            });
            const res = await fetchImpl(url, {
                method: "POST",
                headers: {
                    Authorization: `Basic ${auth}`,
                    "Content-Type": "application/x-www-form-urlencoded",
                },
                body: body.toString(),
            });
            if (!res.ok) {
                const detail = await res.text().catch(() => "");
                throw new Error(
                    `Twilio SMS failed (${res.status}): ${detail.slice(0, 200)}`
                );
            }
        },
    };
}

export function createDevOtpProvider() {
    return {
        name: "dev",
        async sendOtp(target, code) {
            logger.info("Dev OTP issued", {
                target: String(target).includes("@")
                    ? maskEmail(target)
                    : maskPhone(target),
                otpLength: String(code).length,
            });
        },
    };
}

function hasRealEmailProvider(cfg = config) {
    return Boolean(
        (cfg.resendApiKey && (cfg.emailFrom || cfg.smtpFrom)) ||
            resolveSmtpSettings(cfg).configured
    );
}

export function resolveOtpProvider(cfg = config, channel = "phone") {
    const smtpSettings = resolveSmtpSettings(cfg);
    const hasResend = Boolean(
        cfg.resendApiKey && (cfg.emailFrom || cfg.smtpFrom)
    );

    if (cfg.otpProvider === "resend") {
        if (hasResend || cfg.isProduction) {
            return createResendOtpProvider({ cfg });
        }
        return createDevOtpProvider();
    }
    if (
        channel === "email" ||
        cfg.otpProvider === "smtp" ||
        cfg.otpProvider === "email"
    ) {
        if (hasResend && !smtpSettings.configured) {
            return createResendOtpProvider({ cfg });
        }
        if (smtpSettings.configured || cfg.isProduction) {
            return createSmtpOtpProvider({ cfg });
        }
        return createDevOtpProvider();
    }
    if (cfg.otpProvider === "twilio") {
        return createTwilioOtpProvider({
            accountSid: cfg.twilioAccountSid,
            authToken: cfg.twilioAuthToken,
            fromNumber: cfg.twilioFromNumber,
        });
    }
    return createDevOtpProvider();
}

export function otpStorageKey(target, channel = "phone") {
    if (channel === "email") {
        return `email:${String(target).trim().toLowerCase()}`;
    }
    return String(target);
}

export async function issueOtpChallenge(
    target,
    {
        channel = String(target).includes("@") ? "email" : "phone",
        provider = resolveOtpProvider(config, String(target).includes("@") ? "email" : "phone"),
        cfg = config,
    } = {}
) {
    const storageKey = otpStorageKey(target, channel);
    const existing = await prisma.otpChallenge.findUnique({
        where: { phone: storageKey },
        select: { lastSentAt: true },
    });
    if (existing) {
        const elapsed = Date.now() - existing.lastSentAt.getTime();
        if (elapsed < cfg.otpResendCooldownMs) {
            const retryAfterSeconds = Math.max(
                1,
                Math.ceil((cfg.otpResendCooldownMs - elapsed) / 1000)
            );
            return {
                ok: false,
                status: 429,
                error: `Please wait ${retryAfterSeconds}s before requesting another code.`,
                retryAfterSeconds,
            };
        }
    }

    const usingRealProvider = provider.name !== "dev";
    const code = generateOtpCode(cfg.isProduction || usingRealProvider, cfg.devOtpCode);
    const codeHash = hashOtp(storageKey, code, cfg.authSecret);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + cfg.otpTtlMs);

    await prisma.otpChallenge.upsert({
        where: { phone: storageKey },
        create: {
            phone: storageKey,
            codeHash,
            expiresAt,
            attempts: 0,
            lastSentAt: now,
        },
        update: {
            codeHash,
            expiresAt,
            attempts: 0,
            lastSentAt: now,
        },
    });

    await provider.sendOtp(target, code);

    return {
        ok: true,
        demoCode: cfg.isProduction || usingRealProvider ? undefined : code,
    };
}

export async function verifyOtpChallenge(
    target,
    rawCode,
    cfg = config,
    {
        channel = String(target).includes("@") ? "email" : "phone",
        allowDevFallback = !hasRealEmailProvider(cfg),
    } = {}
) {
    const storageKey = otpStorageKey(target, channel);
    const code = String(rawCode || "").replace(/\D/g, "");
    if (code.length !== 6) {
        return { ok: false, error: "Enter a 6-digit verification code" };
    }

    // Universal dev OTP fallback is only permitted outside production when no real SMTP/provider is active
    if (!cfg.isProduction && allowDevFallback && code === cfg.devOtpCode) {
        await prisma.otpChallenge.deleteMany({ where: { phone: storageKey } }).catch(() => {});
        return { ok: true };
    }

    const challenge = await prisma.otpChallenge.findUnique({
        where: { phone: storageKey },
    });
    if (!challenge) {
        return {
            ok: false,
            error:
                cfg.isProduction || !allowDevFallback
                    ? "Invalid or expired verification code. Request a new code."
                    : `Invalid code. Use ${cfg.devOtpCode} or request a new code.`,
        };
    }

    if (Date.now() > challenge.expiresAt.getTime()) {
        await prisma.otpChallenge.deleteMany({ where: { phone: storageKey } }).catch(() => {});
        return {
            ok: false,
            error: "Verification code expired. Request a new code.",
        };
    }

    const nextAttempts = challenge.attempts + 1;
    if (nextAttempts > MAX_OTP_ATTEMPTS) {
        await prisma.otpChallenge.deleteMany({ where: { phone: storageKey } }).catch(() => {});
        return { ok: false, error: "Too many attempts. Request a new code." };
    }

    const actual = Buffer.from(hashOtp(storageKey, code, cfg.authSecret));
    const expected = Buffer.from(challenge.codeHash);
    if (
        actual.length !== expected.length ||
        !crypto.timingSafeEqual(actual, expected)
    ) {
        await prisma.otpChallenge.update({
            where: { phone: storageKey },
            data: { attempts: nextAttempts },
        });
        return { ok: false, error: "Invalid verification code" };
    }

    await prisma.otpChallenge.deleteMany({ where: { phone: storageKey } });
    return { ok: true };
}
