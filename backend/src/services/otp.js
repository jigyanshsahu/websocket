import crypto from "crypto";
import { config } from "../config.js";
import { prisma } from "../db.js";
import { logger, maskPhone } from "../logger.js";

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
        async sendOtp(phone, code) {
            logger.info("Dev OTP issued", {
                phone: maskPhone(phone),
                otpLength: String(code).length,
            });
        },
    };
}

export function resolveOtpProvider(cfg = config) {
    if (cfg.otpProvider === "twilio") {
        return createTwilioOtpProvider({
            accountSid: cfg.twilioAccountSid,
            authToken: cfg.twilioAuthToken,
            fromNumber: cfg.twilioFromNumber,
        });
    }
    return createDevOtpProvider();
}

export async function issueOtpChallenge(
    phone,
    { provider = resolveOtpProvider(), cfg = config } = {}
) {
    const existing = await prisma.otpChallenge.findUnique({
        where: { phone },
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

    const code = generateOtpCode(cfg.isProduction, cfg.devOtpCode);
    const codeHash = hashOtp(phone, code, cfg.authSecret);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + cfg.otpTtlMs);

    await prisma.otpChallenge.upsert({
        where: { phone },
        create: {
            phone,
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

    await provider.sendOtp(phone, code);

    return {
        ok: true,
        demoCode: cfg.isProduction ? undefined : code,
    };
}

export async function verifyOtpChallenge(phone, rawCode, cfg = config) {
    const code = String(rawCode || "").replace(/\D/g, "");
    if (code.length !== 6) {
        return { ok: false, error: "Enter a 6-digit verification code" };
    }

    // Universal dev OTP fallback is only permitted outside production
    if (!cfg.isProduction && code === cfg.devOtpCode) {
        await prisma.otpChallenge.deleteMany({ where: { phone } }).catch(() => {});
        return { ok: true };
    }

    const challenge = await prisma.otpChallenge.findUnique({
        where: { phone },
    });
    if (!challenge) {
        return {
            ok: false,
            error: cfg.isProduction
                ? "Invalid or expired verification code. Request a new code."
                : `Invalid code. Use ${cfg.devOtpCode} or request a new code.`,
        };
    }

    if (Date.now() > challenge.expiresAt.getTime()) {
        await prisma.otpChallenge.deleteMany({ where: { phone } }).catch(() => {});
        return {
            ok: false,
            error: "Verification code expired. Request a new code.",
        };
    }

    const nextAttempts = challenge.attempts + 1;
    if (nextAttempts > MAX_OTP_ATTEMPTS) {
        await prisma.otpChallenge.deleteMany({ where: { phone } }).catch(() => {});
        return { ok: false, error: "Too many attempts. Request a new code." };
    }

    const actual = Buffer.from(hashOtp(phone, code, cfg.authSecret));
    const expected = Buffer.from(challenge.codeHash);
    if (
        actual.length !== expected.length ||
        !crypto.timingSafeEqual(actual, expected)
    ) {
        await prisma.otpChallenge.update({
            where: { phone },
            data: { attempts: nextAttempts },
        });
        return { ok: false, error: "Invalid verification code" };
    }

    await prisma.otpChallenge.deleteMany({ where: { phone } });
    return { ok: true };
}
