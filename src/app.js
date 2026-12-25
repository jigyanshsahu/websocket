import express from "express";
import { config } from "./config.js";
import { getRoomsList, getStats, getUsersList } from "./state.js";

export function createApp({ isShuttingDown = () => false } = {}) {
    const app = express();

    app.disable("x-powered-by");

    // Basic security headers (no extra dependencies required)
    app.use((req, res, next) => {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("X-Frame-Options", "DENY");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
        next();
    });

    // CORS headers
    app.use((req, res, next) => {
        res.setHeader("Access-Control-Allow-Origin", config.corsOrigin);
        res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
        if (req.method === "OPTIONS") {
            res.sendStatus(204);
            return;
        }
        next();
    });

    app.use(express.json({ limit: "64kb" }));

    // Lightweight request logger
    app.use((req, res, next) => {
        const start = Date.now();
        res.on("finish", () => {
            const duration = Date.now() - start;
            console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms`);
        });
        next();
    });

    // Health & readiness probes
    app.get("/health", (_req, res) => {
        res.status(200).json({ status: "ok" });
    });

    app.get("/ready", (_req, res) => {
        if (isShuttingDown()) {
            res.status(503).json({ status: "shutting_down" });
            return;
        }
        res.status(200).json({ status: "ready" });
    });

    // Operational API endpoints
    app.get("/api/stats", (_req, res) => {
        res.json(getStats());
    });

    app.get("/api/users", (_req, res) => {
        res.json({ users: getUsersList() });
    });

    app.get("/api/rooms", (_req, res) => {
        res.json({ rooms: getRoomsList() });
    });

    // 404 handler
    app.use((_req, res) => {
        res.status(404).json({ error: "Not Found" });
    });

    // Centralized error handler
    app.use((err, _req, res, _next) => {
        const status = err.status || err.statusCode || 500;
        const message = status >= 500 && config.isProduction
            ? "Internal Server Error"
            : (err.message || "Internal Server Error");

        if (status >= 500) {
            console.error("Unhandled HTTP error:", err);
        }

        res.status(status).json({ error: message });
    });

    return app;
}
