import crypto from "crypto";
import { config } from "../config.js";
import { prisma } from "../db.js";
import {
    revokeOtherSessionPushSubscriptions,
    revokePushSubscriptionsBySession,
} from "./push.js";

function mapUserRow(row) {
    if (!row) return null;
    return {
        id: row.id,
        phone: row.phone || undefined,
        email: row.email || undefined,
        name: row.name,
        username: row.username,
        bio: row.bio,
        avatar: row.avatar,
        appearance: row.appearance === "dark" ? "dark" : "light",
        readReceipts: row.readReceipts !== false,
        messagePreviews: row.messagePreviews !== false,
        blockedCount: Number(row._count?.blockedByMe ?? 0),
        activeSessionsCount: Number(row._count?.sessions ?? 1),
    };
}

export function parseDeviceLabel(userAgent = "") {
    const ua = String(userAgent || "");
    if (!ua) return "Unknown Device";
    if (/krypt/i.test(ua)) return "KRYPT Client";

    let browser = "Browser";
    if (/edg\//i.test(ua)) browser = "Edge";
    else if (/chrome|crios/i.test(ua)) browser = "Chrome";
    else if (/firefox|fxios/i.test(ua)) browser = "Firefox";
    else if (/safari/i.test(ua)) browser = "Safari";
    else if (/node/i.test(ua)) browser = "Node Client";

    let os = "";
    if (/iphone|ipad/i.test(ua)) os = "iOS";
    else if (/android/i.test(ua)) os = "Android";
    else if (/windows/i.test(ua)) os = "Windows";
    else if (/mac os x|macintosh/i.test(ua)) os = "macOS";
    else if (/linux/i.test(ua)) os = "Linux";

    return os ? `${browser} on ${os}` : browser;
}

export function normalizePhone(countryCode = "+1", rawPhone = "") {
    const codeDigits = String(countryCode).replace(/\D/g, "");
    const phoneDigits = String(rawPhone).replace(/\D/g, "");
    if (!phoneDigits || phoneDigits.length < 7 || phoneDigits.length > 15) {
        return null;
    }
    return `+${codeDigits}${phoneDigits}`;
}

export function normalizeEmail(rawEmail = "") {
    const clean = String(rawEmail || "").trim().toLowerCase();
    if (!clean || clean.length > 255) return null;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return null;
    return clean;
}

export function sanitizeUsername(raw = "") {
    return String(raw)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._]/g, "");
}

function base64UrlEncode(input) {
    return Buffer.from(input)
        .toString("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");
}

function base64UrlDecode(str) {
    const padded = str.replace(/-/g, "+").replace(/_/g, "/");
    const padLen = (4 - (padded.length % 4)) % 4;
    return Buffer.from(padded + "=".repeat(padLen), "base64").toString("utf8");
}

export function signToken(payload, ttlMs = config.sessionTtlMs) {
    const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const body = base64UrlEncode(
        JSON.stringify({
            ...payload,
            jti: payload.jti || crypto.randomUUID(),
            iat: Date.now(),
            exp: Date.now() + ttlMs,
        })
    );
    const data = `${header}.${body}`;
    const sig = crypto
        .createHmac("sha256", config.authSecret)
        .update(data)
        .digest("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");
    return `${data}.${sig}`;
}

export function verifyToken(token) {
    if (!token || typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const [header, body, sig] = parts;
    const expectedSig = crypto
        .createHmac("sha256", config.authSecret)
        .update(`${header}.${body}`)
        .digest("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");

    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (
        sigBuf.length !== expectedBuf.length ||
        !crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
        return null;
    }

    try {
        const payload = JSON.parse(base64UrlDecode(body));
        if (!payload || typeof payload.exp !== "number" || Date.now() > payload.exp) {
            return null;
        }
        return payload;
    } catch {
        return null;
    }
}

export function parseCookies(header = "") {
    const result = {};
    if (!header || typeof header !== "string") return result;
    header.split(";").forEach((part) => {
        const idx = part.indexOf("=");
        if (idx <= 0) return;
        const key = part.slice(0, idx).trim();
        const val = part.slice(idx + 1).trim();
        try {
            result[decodeURIComponent(key)] = decodeURIComponent(val);
        } catch {
            result[key] = val;
        }
    });
    return result;
}

export function setSessionCookie(req, res, token) {
    const maxAgeSec = Math.floor(config.sessionTtlMs / 1000);
    const isSecure =
        req.secure || req.headers["x-forwarded-proto"] === "https";
    const parts = [
        `${config.sessionCookieName}=${encodeURIComponent(token)}`,
        "Path=/",
        "HttpOnly",
        "SameSite=Lax",
        `Max-Age=${maxAgeSec}`,
    ];
    if (isSecure) parts.push("Secure");
    res.setHeader("Set-Cookie", parts.join("; "));
}

export function clearSessionCookie(res) {
    res.setHeader(
        "Set-Cookie",
        `${config.sessionCookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
    );
}

export function extractToken(req) {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
        return authHeader.slice(7).trim();
    }
    const cookies = parseCookies(req.headers.cookie);
    return cookies[config.sessionCookieName] || null;
}

const USER_COUNTS_INCLUDE = {
    _count: {
        select: {
            blockedByMe: true,
            sessions: {
                where: { revokedAt: null },
            },
        },
    },
};

export async function findUserById(userId) {
    const row = await prisma.user.findUnique({
        where: { id: userId },
        include: USER_COUNTS_INCLUDE,
    });
    return mapUserRow(row);
}

export async function findUserByPhone(phone) {
    if (!phone) return null;
    const row = await prisma.user.findUnique({
        where: { phone },
        include: USER_COUNTS_INCLUDE,
    });
    return mapUserRow(row);
}

export async function findUserByEmail(email) {
    if (!email) return null;
    const row = await prisma.user.findUnique({
        where: { email },
        include: USER_COUNTS_INCLUDE,
    });
    return mapUserRow(row);
}

export async function isUsernameAvailable(username, excludeUserId = null) {
    const clean = sanitizeUsername(username);
    if (clean.length < 3 || clean.length > 24) return false;

    const existing = await prisma.user.findFirst({
        where: {
            username: clean,
            ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
        },
        select: { id: true },
    });
    return !existing;
}

function isUniqueConstraintError(err) {
    return Boolean(err && (err.code === "P2002" || err.code === "23505"));
}

export async function createUser({ phone, email, name, username }) {
    const cleanUsername = sanitizeUsername(username);
    const id = crypto.randomUUID();
    try {
        const created = await prisma.user.create({
            data: {
                id,
                phone: phone || null,
                email: email || null,
                name: String(name || "").trim(),
                username: cleanUsername,
            },
        });
        if (config.kryptBotEnabled) {
            const { ensureDefaultKryptBotConversationForUser } = await import(
                "./kryptbot.js"
            );
            await ensureDefaultKryptBotConversationForUser(created.id).catch(
                () => {}
            );
        }
        return { user: mapUserRow(created) };
    } catch (err) {
        if (isUniqueConstraintError(err)) {
            const target = JSON.stringify(
                err.meta?.target || err.detail || err.constraint || ""
            ).toLowerCase();
            if (target.includes("phone")) {
                return { error: "Phone number is already registered" };
            }
            if (target.includes("email")) {
                return { error: "Email address is already registered" };
            }
            return { error: "Username is already taken" };
        }
        throw err;
    }
}

export async function updateUser(userId, patch) {
    const existing = await findUserById(userId);
    if (!existing) return null;

    let nextName = existing.name;
    if (typeof patch.name === "string") {
        const trimmedName = patch.name.trim();
        if (trimmedName.length < 2) {
            return { error: "Display name must be at least 2 characters" };
        }
        nextName = trimmedName.slice(0, 120);
    }

    const nextBio =
        typeof patch.bio === "string"
            ? patch.bio.trim().slice(0, 280)
            : existing.bio;
    let nextUsername = existing.username;

    if (typeof patch.username === "string") {
        const clean = sanitizeUsername(patch.username);
        if (clean.length < 3 || clean.length > 24) {
            return { error: "Username must be 3–24 characters" };
        }
        const available = await isUsernameAvailable(clean, userId);
        if (!available) {
            return { error: "Username is already taken" };
        }
        nextUsername = clean;
    }

    let nextAppearance = existing.appearance;
    if (patch.appearance !== undefined) {
        if (patch.appearance !== "light" && patch.appearance !== "dark") {
            return { error: "Invalid appearance mode" };
        }
        nextAppearance = patch.appearance;
    }

    let nextReadReceipts = existing.readReceipts;
    if (patch.readReceipts !== undefined) {
        nextReadReceipts = Boolean(patch.readReceipts);
    }

    let nextMessagePreviews = existing.messagePreviews;
    if (patch.messagePreviews !== undefined) {
        nextMessagePreviews = Boolean(patch.messagePreviews);
    }

    let nextAvatar = existing.avatar;
    if (patch.avatar !== undefined) {
        if (typeof patch.avatar !== "string") {
            return { error: "Invalid profile picture value" };
        }
        const trimmedAvatar = patch.avatar.trim();
        if (trimmedAvatar === "") {
            nextAvatar = "";
        } else if (/^https?:\/\//i.test(trimmedAvatar)) {
            if (trimmedAvatar.length > 2048) {
                return { error: "Profile picture URL is too long" };
            }
            nextAvatar = trimmedAvatar;
        } else if (
            /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(
                trimmedAvatar
            )
        ) {
            if (trimmedAvatar.length > 150_000) {
                return { error: "Profile picture image is too large (max 150KB)" };
            }
            nextAvatar = trimmedAvatar;
        } else {
            return {
                error: "Profile picture must be an image upload or http(s) URL",
            };
        }
    }

    try {
        await prisma.user.update({
            where: { id: userId },
            data: {
                name: nextName,
                username: nextUsername,
                bio: nextBio,
                appearance: nextAppearance,
                readReceipts: nextReadReceipts,
                messagePreviews: nextMessagePreviews,
                avatar: nextAvatar,
                updatedAt: new Date(),
            },
        });
        return { user: await findUserById(userId) };
    } catch (err) {
        if (isUniqueConstraintError(err)) {
            return { error: "Username is already taken" };
        }
        throw err;
    }
}

export async function createSession(userId, req = null) {
    const sessionId = crypto.randomUUID();
    const userAgent = String(req?.headers?.["user-agent"] || "").slice(0, 500);
    const deviceLabel = parseDeviceLabel(userAgent);

    await prisma.userSession.create({
        data: {
            id: sessionId,
            userId,
            deviceLabel,
            userAgent,
        },
    });

    const token = signToken({ type: "session", sub: userId, jti: sessionId });
    return { token, sessionId };
}

export async function verifySessionToken(token) {
    const payload = verifyToken(token);
    if (!payload || payload.type !== "session" || !payload.sub || !payload.jti) {
        return null;
    }

    const session = await prisma.userSession.findFirst({
        where: { id: payload.jti, userId: payload.sub },
        select: { id: true, userId: true, lastSeenAt: true, revokedAt: true },
    });
    if (!session || session.revokedAt) {
        return null;
    }

    const lastSeenMs = session.lastSeenAt
        ? new Date(session.lastSeenAt).getTime()
        : 0;
    if (Date.now() - lastSeenMs > 30_000) {
        prisma.userSession
            .update({
                where: { id: session.id },
                data: { lastSeenAt: new Date() },
            })
            .catch(() => {});
    }

    const user = await findUserById(payload.sub);
    if (!user) return null;

    return { user, payload };
}

export async function listUserSessions(userId, currentSessionId = null) {
    const rows = await prisma.userSession.findMany({
        where: { userId, revokedAt: null },
        orderBy: { lastSeenAt: "desc" },
    });

    const sorted = [...rows].sort((a, b) => {
        if (currentSessionId) {
            if (a.id === currentSessionId && b.id !== currentSessionId) return -1;
            if (b.id === currentSessionId && a.id !== currentSessionId) return 1;
        }
        return b.lastSeenAt.getTime() - a.lastSeenAt.getTime();
    });

    return sorted.map((row) => ({
        id: row.id,
        deviceLabel: row.deviceLabel,
        userAgent: row.userAgent,
        createdAt: new Date(row.createdAt).toISOString(),
        lastSeenAt: new Date(row.lastSeenAt).toISOString(),
        isCurrent: Boolean(currentSessionId && row.id === currentSessionId),
    }));
}

export async function revokeSession(sessionId, userId) {
    const res = await prisma.userSession.updateMany({
        where: { id: sessionId, userId, revokedAt: null },
        data: { revokedAt: new Date() },
    });
    if (res.count > 0) {
        await revokePushSubscriptionsBySession(sessionId).catch(() => {});
    }
    return res.count > 0;
}

export async function revokeOtherSessions(userId, currentSessionId) {
    const res = await prisma.userSession.updateMany({
        where: {
            userId,
            revokedAt: null,
            ...(currentSessionId ? { id: { not: currentSessionId } } : {}),
        },
        data: { revokedAt: new Date() },
    });
    if (res.count > 0) {
        await revokeOtherSessionPushSubscriptions(
            userId,
            currentSessionId
        ).catch(() => {});
    }
    return res.count;
}

export async function requireAuth(req, res, next) {
    try {
        const token = extractToken(req);
        const verified = await verifySessionToken(token);
        if (!verified) {
            res.status(401).json({ error: "Authentication required" });
            return;
        }

        req.user = verified.user;
        req.tokenPayload = verified.payload;
        next();
    } catch (err) {
        next(err);
    }
}

export async function revokeToken(payload) {
    if (payload?.jti) {
        await prisma.userSession
            .updateMany({
                where: { id: payload.jti, revokedAt: null },
                data: { revokedAt: new Date() },
            })
            .catch(() => {});
        await revokePushSubscriptionsBySession(payload.jti).catch(() => {});
    }
}

export function toPublicUser(user) {
    return {
        id: user.id,
        phone: user.phone,
        email: user.email,
        name: user.name,
        username: user.username,
        bio: user.bio,
        avatar: user.avatar,
        blockedCount: Number(user.blockedCount ?? 0),
        activeSessionsCount: Number(user.activeSessionsCount ?? 1),
        settings: {
            appearance: user.appearance === "dark" ? "dark" : "light",
            readReceipts: user.readReceipts !== false,
            messagePreviews: user.messagePreviews !== false,
        },
    };
}
