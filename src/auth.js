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
        verifiedDevices: row.verified_devices,
        passcodeLabel: row.passcode_label,
        blockedCount: row.blocked_count,
    };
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
    const { rows } = await query("SELECT * FROM users WHERE id = $1 LIMIT 1", [userId]);
    return mapUserRow(rows[0]);
}

export async function findUserByPhone(phone) {
    const { rows } = await query("SELECT * FROM users WHERE phone = $1 LIMIT 1", [phone]);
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

    const nextName =
        typeof patch.name === "string" && patch.name.trim()
            ? patch.name.trim()
            : existing.name;
    const nextBio =
        typeof patch.bio === "string" ? patch.bio.trim() : existing.bio;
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

    try {
        const { rows } = await query(
            `
            UPDATE users
            SET name = $2, username = $3, bio = $4, updated_at = NOW()
            WHERE id = $1
            RETURNING *;
            `,
            [userId, nextName, nextUsername, nextBio]
        );
        return { user: mapUserRow(rows[0]) };
    } catch (err) {
        if (err && err.code === "23505") {
            return { error: "Username is already taken" };
        }
        throw err;
    }
}

export async function requireAuth(req, res, next) {
    try {
        const token = extractToken(req);
        const payload = verifyToken(token);
        if (!payload || payload.type !== "session" || !payload.sub) {
            res.status(401).json({ error: "Authentication required" });
            return;
        }

        const user = await findUserById(payload.sub);
        if (!user) {
            res.status(401).json({ error: "User session no longer exists" });
            return;
        }

        req.user = user;
        req.tokenPayload = payload;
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

export function revokeToken(payload) {
    if (payload?.jti) {
        revokedTokenIds.add(payload.jti);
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
        verifiedDevices: user.verifiedDevices,
        passcodeLabel: user.passcodeLabel,
        blockedCount: user.blockedCount,
    };
}
