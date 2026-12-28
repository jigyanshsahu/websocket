import { closeDb, pingDb, seedDemoData } from "./db.js";
import { logger } from "./logger.js";

async function runSeed() {
    await pingDb();
    await seedDemoData();
    logger.info("Seed completed successfully");
}

runSeed()
    .catch((err) => {
        logger.error("Seed failed", { err });
        process.exitCode = 1;
    })
    .finally(async () => {
        await closeDb();
    });
