import crypto from "crypto";
import { config } from "./config.js";

const MAX_OTP_ATTEMPTS = 5;

// In-memory auth stores
const usersById = new Map();
const userIdByPhone = new Map();
const userIdByUsername = new Map();
const otpChallenges = new Map(); // normalizedPhone -> { codeHash, expiresAt, attempts }
const revokedTokenIds = new Set();

// Seed default demo account matching the mobile UI so login works immediately
function seedDefaultUser() {
    const id = "user-clara-vance";
    const phone = "+15550192834";
    const username = "claravance";
    const user = {
        id,
        phone,
        name: "Clara Vance",
        username,
        bio: "Bookbinder & typographer. Quietly reading in Lisbon.",
        avatar:
            "https://lh3.googleusercontent.com/aida-public/AB6AXuDkUUfb01sGj_UIKREzpZo-vL2bNbBEXRpPzfnx6Wb8XR0eft-1yUwVlycmjJ9LzZY61VbUjrtGM43SCMKFs84nH9Jz5A5Bnm2ACKuyJ2QJBHkrlrZ4jjX84IVt8dDaTaQChUWuQCzvzQxPxWYN0wYBwx5uLsygZmyMvQ-Rk8CKl_EoD_9_-AJww7AViA997_TPjIV3kKrJ9Ux3qMH7TzvK5etk1uiE6Yrt-tfAxegm",
        verifiedDevices: 2,
        passcodeLabel: "Face ID & 6-digit PIN",
        blockedCount: 0,
        createdAt: Date.now(),
    };
    usersById.set(id, user);
    userIdByPhone.set(phone, id);
    userIdByUsername.set(username, id);
}

seedDefaultUser();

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

export function requireAuth(req, res, next) {
    const token = extractToken(req);
    const payload = verifyToken(token);
    if (!payload || payload.type !== "session" || !payload.sub) {
        res.status(401).json({ error: "Authentication required" });
        return;
    }

    const user = usersById.get(payload.sub);
    if (!user) {
        res.status(401).json({ error: "User session no longer exists" });
        return;
    }

    req.user = user;
    req.tokenPayload = payload;
    next();
}

export function createOtpChallenge(phone) {
    const code = String(crypto.randomInt(100000, 1000000));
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

    const challenge = otpChallenges.get(phone);
    if (!challenge) {
        return { ok: false, error: "No active verification code. Request a new code." };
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

export function findUserByPhone(phone) {
    const id = userIdByPhone.get(phone);
    return id ? usersById.get(id) : null;
}

export function isUsernameAvailable(username, excludeUserId = null) {
    const clean = sanitizeUsername(username);
    if (clean.length < 3 || clean.length > 24) return false;
    const ownerId = userIdByUsername.get(clean);
    if (!ownerId) return true;
    return excludeUserId ? ownerId === excludeUserId : false;
}

export function createUser({ phone, name, username }) {
    const cleanUsername = sanitizeUsername(username);
    const id = `user-${crypto.randomUUID()}`;
    const user = {
        id,
        phone,
        name: String(name || "").trim(),
        username: cleanUsername,
        bio: "New on KRYPT.",
        avatar: "",
        verifiedDevices: 1,
        passcodeLabel: "6-digit PIN",
        blockedCount: 0,
        createdAt: Date.now(),
    };
    usersById.set(id, user);
    userIdByPhone.set(phone, id);
    userIdByUsername.set(cleanUsername, id);
    return user;
}

export function updateUser(userId, patch) {
    const existing = usersById.get(userId);
    if (!existing) return null;

    if (typeof patch.username === "string") {
        const clean = sanitizeUsername(patch.username);
        if (!isUsernameAvailable(clean, userId)) {
            return { error: "Username is invalid or already taken" };
        }
        userIdByUsername.delete(existing.username);
        existing.username = clean;
        userIdByUsername.set(clean, userId);
    }

    if (typeof patch.name === "string" && patch.name.trim()) {
        existing.name = patch.name.trim();
    }

    if (typeof patch.bio === "string") {
        existing.bio = patch.bio.trim();
    }

    return { user: existing };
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
