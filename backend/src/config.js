import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __configDir = path.dirname(fileURLToPath(import.meta.url));
for (const candidate of [
    path.resolve(__configDir, "../.env"),
    path.resolve(__configDir, "../../.env"),
]) {
    if (
        process.env.NODE_ENV !== "test" &&
        typeof process.loadEnvFile === "function" &&
        fs.existsSync(candidate)
    ) {
        try {
            process.loadEnvFile(candidate);
        } catch {
            // Ignore malformed .env line errors and keep existing env vars
        }
        break;
    }
}

const DEFAULT_DEV_AUTH_SECRET = "krypt-dev-auth-secret-change-in-prod";

function parsePositiveInt(value, fallback) {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function parseBoolean(value, fallback = false) {
    if (value === undefined || value === null || value === "") return fallback;
    const norm = String(value).trim().toLowerCase();
    if (norm === "true" || norm === "1" || norm === "yes") return true;
    if (norm === "false" || norm === "0" || norm === "no") return false;
    return fallback;
}

function parseCorsOrigins(raw, isProduction) {
    const trimmed = String(raw || "").trim();
    if (!trimmed) {
        return isProduction ? [] : ["*"];
    }
    if (trimmed === "*") {
        return ["*"];
    }
    return trimmed
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
}

function parseTrustProxy(raw, isProduction) {
    if (raw === undefined || raw === null || raw === "") {
        return isProduction ? 1 : false;
    }
    if (raw === "true") return true;
    if (raw === "false") return false;
    const num = Number(raw);
    return Number.isInteger(num) && num >= 0 ? num : raw;
}

export function loadConfig(env = process.env) {
    const nodeEnv = env.NODE_ENV || "development";
    const isProduction = nodeEnv === "production";
    const authSecret = env.AUTH_SECRET || DEFAULT_DEV_AUTH_SECRET;
    const corsOrigins = parseCorsOrigins(env.CORS_ORIGIN, isProduction);
    const otpProvider = String(
        env.OTP_PROVIDER || (isProduction ? "twilio" : "dev")
    )
        .trim()
        .toLowerCase();

    if (isProduction) {
        if (
            !env.AUTH_SECRET ||
            authSecret === DEFAULT_DEV_AUTH_SECRET ||
            authSecret.length < 32
        ) {
            throw new Error(
                "AUTH_SECRET must be set to a strong secret (>= 32 chars) in production"
            );
        }
        if (corsOrigins.length === 0 || corsOrigins.includes("*")) {
            throw new Error(
                "CORS_ORIGIN must specify explicit origin(s) and cannot be '*' in production"
            );
        }
        if (otpProvider === "dev") {
            throw new Error("OTP_PROVIDER cannot be 'dev' in production");
        }
        if (
            otpProvider === "twilio" &&
            (!env.TWILIO_ACCOUNT_SID ||
                !env.TWILIO_AUTH_TOKEN ||
                !env.TWILIO_FROM_NUMBER)
        ) {
            throw new Error(
                "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER are required when OTP_PROVIDER=twilio in production"
            );
        }
        if (
            (otpProvider === "smtp" || otpProvider === "email") &&
            (!env.SMTP_USER || !env.SMTP_PASS)
        ) {
            throw new Error(
                "SMTP_USER and SMTP_PASS are required when OTP_PROVIDER=smtp in production"
            );
        }
        if (
            otpProvider === "resend" &&
            (!env.RESEND_API_KEY || !env.EMAIL_FROM)
        ) {
            throw new Error(
                "RESEND_API_KEY and EMAIL_FROM are required when OTP_PROVIDER=resend in production"
            );
        }
        if (
            !env.S3_ENDPOINT ||
            !env.S3_BUCKET ||
            !env.S3_ACCESS_KEY ||
            !env.S3_SECRET_KEY
        ) {
            throw new Error(
                "S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY, and S3_SECRET_KEY are required in production"
            );
        }
        if (
            parseBoolean(env.PUSH_ENABLED, true) &&
            (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY)
        ) {
            throw new Error(
                "VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are required in production when PUSH_ENABLED is true"
            );
        }
    }

    return Object.freeze({
        nodeEnv,
        isProduction,
        host: env.HOST || "0.0.0.0",
        port: parsePositiveInt(env.PORT, 3000),
        corsOrigins,
        trustProxy: parseTrustProxy(env.TRUST_PROXY, isProduction),
        maxMessageSize: parsePositiveInt(env.MAX_MESSAGE_SIZE, 64 * 1024),
        heartbeatInterval: parsePositiveInt(env.HEARTBEAT_INTERVAL, 30_000),
        wsAuthTimeoutMs: parsePositiveInt(env.WS_AUTH_TIMEOUT_MS, 5_000),
        shutdownTimeout: parsePositiveInt(env.SHUTDOWN_TIMEOUT, 5_000),
        authSecret,
        sessionTtlMs: parsePositiveInt(
            env.SESSION_TTL_MS,
            7 * 24 * 60 * 60 * 1000
        ),
        otpTtlMs: parsePositiveInt(env.OTP_TTL_MS, 5 * 60 * 1000),
        otpResendCooldownMs: parsePositiveInt(
            env.OTP_RESEND_COOLDOWN_MS,
            30_000
        ),
        otpProvider,
        devOtpCode: env.DEV_OTP_CODE || "123456",
        twilioAccountSid: env.TWILIO_ACCOUNT_SID || "",
        twilioAuthToken: env.TWILIO_AUTH_TOKEN || "",
        twilioFromNumber: env.TWILIO_FROM_NUMBER || "",
        smtpHost: env.SMTP_HOST || "",
        smtpPort: env.SMTP_PORT ? parsePositiveInt(env.SMTP_PORT, 0) : 0,
        smtpSecure:
            env.SMTP_SECURE !== undefined && env.SMTP_SECURE !== ""
                ? parseBoolean(env.SMTP_SECURE, false)
                : undefined,
        smtpUser: env.SMTP_USER || "",
        smtpPass: env.SMTP_PASS || "",
        smtpFrom: env.SMTP_FROM || "",
        resendApiKey: String(env.RESEND_API_KEY || "").trim(),
        emailFrom: String(env.EMAIL_FROM || env.SMTP_FROM || "").trim(),
        groqApiKey: String(env.GROQ_API_KEY || "").trim(),
        groqModel:
            String(env.GROQ_MODEL || "qwen/qwen3.8-27b").trim() ||
            "qwen/qwen3.8-27b",
        kryptBotEnabled: parseBoolean(env.KRYPTBOT_ENABLED, true),
        cloudinaryCloudName: String(env.CLOUDINARY_CLOUD_NAME || "").trim(),
        cloudinaryApiKey: String(env.CLOUDINARY_API_KEY || "").trim(),
        cloudinaryApiSecret: String(env.CLOUDINARY_API_SECRET || "").trim(),
        cloudinaryFolder:
            String(env.CLOUDINARY_FOLDER || "krypt/avatars").trim() ||
            "krypt/avatars",
        avatarMaxBytes: parsePositiveInt(
            env.AVATAR_MAX_BYTES,
            5 * 1024 * 1024
        ),
        seedDemoData: parseBoolean(env.SEED_DEMO_DATA, false),
        sessionCookieName: "krypt_session",
        databaseUrl:
            env.DATABASE_URL ||
            "postgresql://krypt:krypt_secret@localhost:5432/krypt",
        logLevel: env.LOG_LEVEL || (isProduction ? "info" : "debug"),
        turnSecret: env.TURN_SECRET || "",
        turnCredentialTtlSeconds: parsePositiveInt(
            env.TURN_CREDENTIAL_TTL_SECONDS,
            3600
        ),
        s3Endpoint: env.S3_ENDPOINT || "",
        s3PublicEndpoint: env.S3_PUBLIC_ENDPOINT || env.S3_ENDPOINT || "",
        s3Bucket: env.S3_BUCKET || "krypt-media",
        s3Region: env.S3_REGION || "us-east-1",
        s3AccessKey: env.S3_ACCESS_KEY || "",
        s3SecretKey: env.S3_SECRET_KEY || "",
        mediaMaxBytes: parsePositiveInt(
            env.MEDIA_MAX_BYTES,
            25 * 1024 * 1024
        ),
        mediaLocalDir: env.MEDIA_LOCAL_DIR || "./data/media",
        pushEnabled: parseBoolean(env.PUSH_ENABLED, true),
        vapidPublicKey: String(env.VAPID_PUBLIC_KEY || "").trim(),
        vapidPrivateKey: String(env.VAPID_PRIVATE_KEY || "").trim(),
        vapidSubject: String(
            env.VAPID_SUBJECT || "mailto:notifications@krypt.local"
        ).trim(),
        vapidKeyFile: env.VAPID_KEY_FILE || "./data/vapid.json",
        expoAccessToken: String(env.EXPO_ACCESS_TOKEN || "").trim(),
        expoPushUrl:
            env.EXPO_PUSH_URL || "https://exp.host/--/api/v2/push/send",
        fcmServerKey: String(env.FCM_SERVER_KEY || "").trim(),
    });
}

export const config = loadConfig();

export function getIceServers(userId = null, env = process.env) {
    let base = [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
    ];
    if (env.ICE_SERVERS_JSON) {
        try {
            const parsed = JSON.parse(env.ICE_SERVERS_JSON);
            if (Array.isArray(parsed) && parsed.length > 0) {
                base = parsed;
            }
        } catch {
            // Fall back to default STUN servers
        }
    }
    if (env.TURN_URL) {
        const turnSecret = env.TURN_SECRET || "";
        if (turnSecret) {
            const ttl = parsePositiveInt(
                env.TURN_CREDENTIAL_TTL_SECONDS,
                3600
            );
            const expiresAt = Math.floor(Date.now() / 1000) + ttl;
            const username = `${expiresAt}:${userId || "krypt"}`;
            const credential = crypto
                .createHmac("sha1", turnSecret)
                .update(username)
                .digest("base64");
            base = [
                ...base,
                {
                    urls: env.TURN_URL,
                    username,
                    credential,
                },
            ];
        } else {
            const turnEntry = { urls: env.TURN_URL };
            if (env.TURN_USERNAME) turnEntry.username = env.TURN_USERNAME;
            if (env.TURN_CREDENTIAL) turnEntry.credential = env.TURN_CREDENTIAL;
            base = [...base, turnEntry];
        }
    }
    return base;
}
