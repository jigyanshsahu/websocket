import http from "http";
import { config } from "./src/config.js";
import { createApp } from "./src/app.js";
import { closeDb, initDb } from "./src/db.js";
import { logger } from "./src/logger.js";
import { startCleanupScheduler } from "./src/services/cleanup.js";
import { attachWebSocketServer } from "./src/ws/websocket.js";

let shuttingDown = false;
let exitScheduled = false;
let stopCleanup = () => {};

const app = createApp({ isShuttingDown: () => shuttingDown });
const server = http.createServer(app);
const { closeWebSocketServer } = attachWebSocketServer(server);

function scheduleExit(code) {
    if (exitScheduled) return;
    exitScheduled = true;
    setTimeout(() => process.exit(code), 0);
}

function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("Shutting down server", { signal });

    const forceTimer = setTimeout(() => {
        logger.error("Forced exit after shutdown timeout");
        scheduleExit(1);
    }, config.shutdownTimeout);
    forceTimer.unref();

    stopCleanup();
    closeWebSocketServer(() => {
        server.close(async () => {
            try {
                await closeDb();
            } catch (err) {
                logger.error("Error closing database pool", { err });
            }
            logger.info("Server closed");
            scheduleExit(0);
        });
    });
}

["SIGINT", "SIGTERM"].forEach((signal) =>
    process.on(signal, () => shutdown(signal))
);

process.on("unhandledRejection", (reason) => {
    logger.error("Unhandled promise rejection", {
        reason: reason instanceof Error ? reason : String(reason),
    });
});

process.on("uncaughtException", (err) => {
    logger.error("Uncaught exception", { err });
    shutdown("uncaughtException");
});

async function start() {
    await initDb();
    stopCleanup = startCleanupScheduler();
    server.listen(config.port, config.host, () => {
        logger.info("Server listening", {
            host: config.host,
            port: config.port,
            nodeEnv: config.nodeEnv,
        });
    });
}

start().catch((err) => {
    logger.error("Failed to initialize database or start server", { err });
    process.exit(1);
});
