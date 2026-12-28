import crypto from "crypto";
import express from "express";
import { config } from "./config.js";
import { pingDb } from "./db.js";
import { logger } from "./logger.js";
import { createRateLimiter } from "./middleware/rateLimit.js";
import { createAuthRouter } from "./routes/auth.js";
import { createChatRouter } from "./routes/chat.js";
import { createKeysRouter } from "./routes/keys.js";
import { createMediaRouter } from "./routes/media.js";
import { createNotificationsRouter } from "./routes/notifications.js";

export function createApp({ isShuttingDown = () => false, rateLimiters = {} } = {}) {
    const app = express();

    app.disable("x-powered-by");
    app.set("trust proxy", config.trustProxy);

    // Security headers
    app.use((_req, res, next) => {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("X-Frame-Options", "DENY");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
        if (config.isProduction) {
            res.setHeader(
                "Strict-Transport-Security",
                "max-age=31536000; includeSubDomains"
            );
        }
        next();
    });

    // Strict CORS handling
    app.use((req, res, next) => {
        const origin = req.headers.origin;
        const allowWildcard = config.corsOrigins.includes("*");

        if (origin) {
            if (
                (!config.isProduction && allowWildcard) ||
                config.corsOrigins.includes(origin)
            ) {
                res.setHeader("Access-Control-Allow-Origin", origin);
                res.setHeader("Vary", "Origin");
                res.setHeader("Access-Control-Allow-Credentials", "true");
            }
        } else if (!config.isProduction && allowWildcard) {
            res.setHeader("Access-Control-Allow-Origin", "*");
        }

        res.setHeader(
            "Access-Control-Allow-Methods",
            "GET,POST,PATCH,DELETE,OPTIONS"
        );
        res.setHeader(
            "Access-Control-Allow-Headers",
            "Content-Type,Authorization,X-Request-Id"
        );
        if (req.method === "OPTIONS") {
            res.sendStatus(204);
            return;
        }
        next();
    });

    // Request ID & structured request logger
    app.use((req, res, next) => {
        const reqId =
            typeof req.headers["x-request-id"] === "string" &&
            req.headers["x-request-id"].trim()
                ? req.headers["x-request-id"].trim().slice(0, 64)
                : crypto.randomUUID();
        req.requestId = reqId;
        res.setHeader("X-Request-Id", reqId);

        const start = Date.now();
        res.on("finish", () => {
            logger.info("http_request", {
                requestId: reqId,
                method: req.method,
                path: req.originalUrl,
                status: res.statusCode,
                durationMs: Date.now() - start,
            });
        });
        next();
    });

    app.use(express.json({ limit: "256kb" }));

    // Health & readiness probes
    app.get("/health", (_req, res) => {
        res.status(200).json({ status: "ok" });
    });

    app.get("/ready", async (_req, res) => {
        if (isShuttingDown()) {
            res.status(503).json({ status: "shutting_down" });
            return;
        }
        try {
            await pingDb();
            res.status(200).json({ status: "ready", database: "connected" });
        } catch {
            res.status(503).json({ status: "db_unavailable" });
        }
    });

    const apiGeneralLimiter =
        rateLimiters.apiGeneralLimiter ||
        createRateLimiter({
            windowMs: 60_000,
            max: 300,
            message: "Too many API requests. Please slow down.",
        });

    app.use("/api", apiGeneralLimiter);
    app.use("/api/auth", createAuthRouter(rateLimiters));
    app.use("/api/keys", createKeysRouter());
    app.use("/api/media", createMediaRouter());
    app.use("/api/notifications", createNotificationsRouter());
    app.use("/api", createChatRouter());

    // 404 handler
    app.use((_req, res) => {
        res.status(404).json({ error: "Not Found" });
    });

    // Centralized error handler
    app.use((err, req, res, _next) => {
        const status = err.status || err.statusCode || 500;
        const message =
            status >= 500 && config.isProduction
                ? "Internal Server Error"
                : err.message || "Internal Server Error";

        if (status >= 500) {
            logger.error("Unhandled HTTP error", {
                requestId: req.requestId,
                status,
                err,
            });
        }

        res.status(status).json({ error: message });
    });

    return app;
}
