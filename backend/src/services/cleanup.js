import { config } from "../config.js";
import { prisma } from "../db.js";
import { logger } from "../logger.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const DEFAULT_CLEANUP_INTERVAL_MS = HOUR_MS;
export const OTP_RETENTION_MS = HOUR_MS;
export const SESSION_RETENTION_MS = 7 * DAY_MS;
export const USED_OPK_RETENTION_MS = 30 * DAY_MS;

export async function runDatabaseCleanup({
    db = prisma,
    now = new Date(),
    sessionTtlMs = config.sessionTtlMs,
    otpRetentionMs = OTP_RETENTION_MS,
    sessionRetentionMs = SESSION_RETENTION_MS,
    usedOpkRetentionMs = USED_OPK_RETENTION_MS,
} = {}) {
    const nowMs = now.getTime();
    const otpCutoff = new Date(nowMs - otpRetentionMs);
    const revokedCutoff = new Date(nowMs - sessionRetentionMs);
    const inactiveSessionCutoff = new Date(nowMs - sessionTtlMs - sessionRetentionMs);
    const usedOpkCutoff = new Date(nowMs - usedOpkRetentionMs);

    const [otpRes, sessionRes, opkRes] = await Promise.all([
        db.otpChallenge.deleteMany({
            where: { expiresAt: { lt: otpCutoff } },
        }),
        db.userSession.deleteMany({
            where: {
                OR: [
                    { revokedAt: { lt: revokedCutoff } },
                    { lastSeenAt: { lt: inactiveSessionCutoff } },
                ],
            },
        }),
        db.oneTimePreKey.deleteMany({
            where: { usedAt: { lt: usedOpkCutoff } },
        }),
    ]);

    return {
        deletedOtps: otpRes?.count ?? 0,
        deletedSessions: sessionRes?.count ?? 0,
        deletedUsedOpks: opkRes?.count ?? 0,
    };
}

export function startCleanupScheduler({
    intervalMs = DEFAULT_CLEANUP_INTERVAL_MS,
    runCleanup = runDatabaseCleanup,
} = {}) {
    const execute = () => {
        runCleanup()
            .then((counts) => {
                if (
                    counts.deletedOtps > 0 ||
                    counts.deletedSessions > 0 ||
                    counts.deletedUsedOpks > 0
                ) {
                    logger.info("Database cleanup completed", counts);
                }
            })
            .catch((err) => {
                logger.warn("Database cleanup failed", { err });
            });
    };

    const timer = setInterval(execute, intervalMs);
    if (typeof timer.unref === "function") timer.unref();

    return () => {
        clearInterval(timer);
    };
}
