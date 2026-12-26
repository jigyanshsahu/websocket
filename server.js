import http from "http";
import { config } from "./src/config.js";
import { createApp } from "./src/app.js";
import { closeDb, initDb } from "./src/db.js";
import { attachWebSocketServer } from "./src/websocket.js";

let shuttingDown = false;
let exitScheduled = false;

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
    console.log(`\nReceived ${signal}. Shutting down server...`);

    const forceTimer = setTimeout(() => {
        console.error("Forced exit after shutdown timeout.");
        scheduleExit(1);
    }, config.shutdownTimeout);
    forceTimer.unref();

    closeWebSocketServer(() => {
        server.close(async () => {
            try {
                await closeDb();
            } catch (err) {
                console.error("Error closing database pool:", err);
            }
            console.log("Server closed.");
            scheduleExit(0);
        });
    });
}

["SIGINT", "SIGTERM"].forEach((signal) => process.on(signal, () => shutdown(signal)));

process.on("unhandledRejection", (reason) => {
    console.error("Unhandled promise rejection:", reason);
});

process.on("uncaughtException", (err) => {
    console.error("Uncaught exception:", err);
    shutdown("uncaughtException");
});

async function start() {
    await initDb();
    server.listen(config.port, config.host, () => {
        console.log(
            `Server running on http://${config.host}:${config.port} (${config.nodeEnv})`
        );
    });
}

start().catch((err) => {
    console.error("Failed to initialize database or start server:", err);
    process.exit(1);
});
