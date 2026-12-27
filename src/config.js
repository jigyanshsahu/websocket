function parsePositiveInt(value, fallback) {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function getIceServers() {
    let base = [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
    ];
    if (process.env.ICE_SERVERS_JSON) {
        try {
            const parsed = JSON.parse(process.env.ICE_SERVERS_JSON);
            if (Array.isArray(parsed) && parsed.length > 0) {
                base = parsed;
            }
        } catch {
            // Fall back to default STUN servers
        }
    }
    if (process.env.TURN_URL) {
        const turnEntry = { urls: process.env.TURN_URL };
        if (process.env.TURN_USERNAME) turnEntry.username = process.env.TURN_USERNAME;
        if (process.env.TURN_CREDENTIAL) turnEntry.credential = process.env.TURN_CREDENTIAL;
        base = [...base, turnEntry];
    }
    return base;
}

export const config = Object.freeze({
    nodeEnv: process.env.NODE_ENV || "development",
    isProduction: process.env.NODE_ENV === "production",
    host: process.env.HOST || "0.0.0.0",
    port: parsePositiveInt(process.env.PORT, 3000),
    corsOrigin: process.env.CORS_ORIGIN || "*",
    maxMessageSize: parsePositiveInt(process.env.MAX_MESSAGE_SIZE, 64 * 1024), // 64 KB
    heartbeatInterval: parsePositiveInt(process.env.HEARTBEAT_INTERVAL, 30_000), // ms
    maxHistory: parsePositiveInt(process.env.MAX_HISTORY, 50),
    shutdownTimeout: parsePositiveInt(process.env.SHUTDOWN_TIMEOUT, 5_000), // ms
    authSecret: process.env.AUTH_SECRET || "krypt-dev-auth-secret-change-in-prod",
    sessionTtlMs: parsePositiveInt(process.env.SESSION_TTL_MS, 7 * 24 * 60 * 60 * 1000), // 7 days
    otpTtlMs: parsePositiveInt(process.env.OTP_TTL_MS, 5 * 60 * 1000), // 5 minutes
    devOtpCode: process.env.DEV_OTP_CODE || "123456",
    sessionCookieName: "krypt_session",
    databaseUrl:
        process.env.DATABASE_URL ||
        "postgresql://krypt:krypt_secret@localhost:5432/krypt",
});
