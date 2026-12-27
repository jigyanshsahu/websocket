import crypto from "crypto";
import { config } from "./config.js";
import { query } from "./db.js";

const MAX_OTP_ATTEMPTS = 5;

const otpChallenges = new Map(); // normalizedPhone -> { codeHash, expiresAt, attempts }
const revokedTokenIds = new Set();

function mapUserRow(row) {
    if (!row) return null;
    return {
        id: row.id,
        phone: row.phone,
        name: row.name,
        username: row.username,
        bio: row.bio,
        avatar: row.avatar,
        appearance: row.appearance === "dark" ? "dark" : "light",
        readReceipts: row.read_receipts !== false,
        messagePreviews: row.message_previews !== false,
        blockedCount: Number(row.blocked_count ?? 0),
        activeSessionsCount: Number(row.active_sessions_count ?? 1),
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

export function sanitizeUsername(raw = "") {
    return String(raw)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._]/g, "");
}

function hashOtp(phone, code) {
    return crypto
        .createHmac("sha256", config.authSecret)
        .update(`${phone}:${code}`)
        .digest("hex");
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
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        return null;
    }

    try {
        const payload = JSON.parse(base64UrlDecode(body));
        if (!payload || typeof payload.exp !== "number" || Date.now() > payload.exp) {
            return null;
        }
        if (payload.jti && revokedTokenIds.has(payload.jti)) {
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

export async function findUserById(userId) {
    const { rows } = await query(
        `
        SELECT
            u.*,
            (SELECT COUNT(*)::int FROM blocked_users b WHERE b.blocker_id = u.id) AS blocked_count,
            (SELECT COUNT(*)::int FROM user_sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL) AS active_sessions_count
        FROM users u
        WHERE u.id = $1
        LIMIT 1;
        `,
        [userId]
    );
    return mapUserRow(rows[0]);
}

export async function findUserByPhone(phone) {
    const { rows } = await query(
        `
        SELECT
            u.*,
            (SELECT COUNT(*)::int FROM blocked_users b WHERE b.blocker_id = u.id) AS blocked_count,
            (SELECT COUNT(*)::int FROM user_sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL) AS active_sessions_count
        FROM users u
        WHERE u.phone = $1
        LIMIT 1;
        `,
        [phone]
    );
    return mapUserRow(rows[0]);
}

export async function isUsernameAvailable(username, excludeUserId = null) {
    const clean = sanitizeUsername(username);
    if (clean.length < 3 || clean.length > 24) return false;

    if (excludeUserId) {
        const { rows } = await query(
            "SELECT 1 FROM users WHERE username = $1 AND id <> $2 LIMIT 1",
            [clean, excludeUserId]
        );
        return rows.length === 0;
    }

    const { rows } = await query(
        "SELECT 1 FROM users WHERE username = $1 LIMIT 1",
        [clean]
    );
    return rows.length === 0;
}

export async function createUser({ phone, name, username }) {
    const cleanUsername = sanitizeUsername(username);
    const id = crypto.randomUUID();
    try {
        const { rows } = await query(
            `
            INSERT INTO users (id, phone, name, username)
            VALUES ($1, $2, $3, $4)
            RETURNING *;
            `,
            [id, phone, String(name || "").trim(), cleanUsername]
        );
        return { user: mapUserRow(rows[0]) };
    } catch (err) {
        if (err && err.code === "23505") {
            const detail = String(err.detail || err.constraint || "").toLowerCase();
            if (detail.includes("phone")) {
                return { error: "Phone number is already registered" };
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
            if (trimmedAvatar.length > 350_000) {
                return { error: "Profile picture image is too large" };
            }
            nextAvatar = trimmedAvatar;
        } else {
            return {
                error: "Profile picture must be an image upload or http(s) URL",
            };
        }
    }

    try {
        await query(
            `
            UPDATE users
            SET
                name = $2,
                username = $3,
                bio = $4,
                appearance = $5,
                read_receipts = $6,
                message_previews = $7,
                avatar = $8,
                updated_at = NOW()
            WHERE id = $1;
            `,
            [
                userId,
                nextName,
                nextUsername,
                nextBio,
                nextAppearance,
                nextReadReceipts,
                nextMessagePreviews,
                nextAvatar,
            ]
        );
        return { user: await findUserById(userId) };
    } catch (err) {
        if (err && err.code === "23505") {
            return { error: "Username is already taken" };
        }
        throw err;
    }
}

export async function createSession(userId, req = null) {
    const sessionId = crypto.randomUUID();
    const userAgent = String(req?.headers?.["user-agent"] || "").slice(0, 500);
    const deviceLabel = parseDeviceLabel(userAgent);

    await query(
        `
        INSERT INTO user_sessions (id, user_id, device_label, user_agent)
        VALUES ($1, $2, $3, $4);
        `,
        [sessionId, userId, deviceLabel, userAgent]
    );

    const token = signToken({ type: "session", sub: userId, jti: sessionId });
    return { token, sessionId };
}

export async function verifySessionToken(token) {
    const payload = verifyToken(token);
    if (!payload || payload.type !== "session" || !payload.sub || !payload.jti) {
        return null;
    }

    const { rows: sessRows } = await query(
        `
        SELECT id, user_id, last_seen_at, revoked_at
        FROM user_sessions
        WHERE id = $1 AND user_id = $2
        LIMIT 1;
        `,
        [payload.jti, payload.sub]
    );
    const session = sessRows[0];
    if (!session || session.revoked_at) {
        return null;
    }

    const lastSeenMs = session.last_seen_at
        ? new Date(session.last_seen_at).getTime()
        : 0;
    if (Date.now() - lastSeenMs > 30_000) {
        query("UPDATE user_sessions SET last_seen_at = NOW() WHERE id = $1;", [
            session.id,
        ]).catch(() => {});
    }

    const user = await findUserById(payload.sub);
    if (!user) return null;

    return { user, payload };
}

export async function listUserSessions(userId, currentSessionId = null) {
    const { rows } = await query(
        `
        SELECT id, device_label, user_agent, created_at, last_seen_at
        FROM user_sessions
        WHERE user_id = $1 AND revoked_at IS NULL
        ORDER BY (id = $2) DESC, last_seen_at DESC;
        `,
        [userId, currentSessionId]
    );

    return rows.map((row) => ({
        id: row.id,
        deviceLabel: row.device_label,
        userAgent: row.user_agent,
        createdAt: new Date(row.created_at).toISOString(),
        lastSeenAt: new Date(row.last_seen_at).toISOString(),
        isCurrent: Boolean(currentSessionId && row.id === currentSessionId),
    }));
}

export async function revokeSession(sessionId, userId) {
    const { rowCount } = await query(
        `
        UPDATE user_sessions
        SET revoked_at = NOW()
        WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL;
        `,
        [sessionId, userId]
    );
    if (rowCount > 0) {
        revokedTokenIds.add(sessionId);
    }
    return rowCount > 0;
}

export async function revokeOtherSessions(userId, currentSessionId) {
    const { rows } = await query(
        `
        UPDATE user_sessions
        SET revoked_at = NOW()
        WHERE user_id = $1
          AND ($2::uuid IS NULL OR id <> $2::uuid)
          AND revoked_at IS NULL
        RETURNING id;
        `,
        [userId, currentSessionId || null]
    );
    rows.forEach((r) => revokedTokenIds.add(r.id));
    return rows.length;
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

export function createOtpChallenge(phone) {
    const code = config.devOtpCode;
    otpChallenges.set(phone, {
        codeHash: hashOtp(phone, code),
        expiresAt: Date.now() + config.otpTtlMs,
        attempts: 0,
    });
    return code;
}

export function verifyOtpChallenge(phone, rawCode) {
    const code = String(rawCode || "").replace(/\D/g, "");
    if (code.length !== 6) {
        return { ok: false, error: "Enter a 6-digit verification code" };
    }

    // Universal fallback OTP ("123456") works without an SMS gateway
    if (code === config.devOtpCode) {
        otpChallenges.delete(phone);
        return { ok: true };
    }

    const challenge = otpChallenges.get(phone);
    if (!challenge) {
        return {
            ok: false,
            error: `Invalid code. Use ${config.devOtpCode} or request a new code.`,
        };
    }

    if (Date.now() > challenge.expiresAt) {
        otpChallenges.delete(phone);
        return { ok: false, error: "Verification code expired. Request a new code." };
    }

    challenge.attempts += 1;
    if (challenge.attempts > MAX_OTP_ATTEMPTS) {
        otpChallenges.delete(phone);
        return { ok: false, error: "Too many attempts. Request a new code." };
    }

    const actual = Buffer.from(hashOtp(phone, code));
    const expected = Buffer.from(challenge.codeHash);
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
        return { ok: false, error: "Invalid verification code" };
    }

    otpChallenges.delete(phone);
    return { ok: true };
}

export async function revokeToken(payload) {
    if (payload?.jti) {
        revokedTokenIds.add(payload.jti);
        await query(
            `
            UPDATE user_sessions
            SET revoked_at = NOW()
            WHERE id = $1 AND revoked_at IS NULL;
            `,
            [payload.jti]
        ).catch(() => {});
    }
}

export function toPublicUser(user) {
    return {
        id: user.id,
        phone: user.phone,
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
