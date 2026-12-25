function parsePositiveInt(value, fallback) {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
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
});
