import express from "express";
import { config } from "../config.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import {
    clearSessionCookie,
    createSession,
    createUser,
    extractToken,
    findUserByPhone,
    isUsernameAvailable,
    listUserSessions,
    normalizePhone,
    requireAuth,
    revokeOtherSessions,
    revokeSession,
    revokeToken,
    sanitizeUsername,
    setSessionCookie,
    signToken,
    toPublicUser,
    updateUser,
    verifyToken,
} from "../services/auth.js";
import {
    issueOtpChallenge,
    verifyOtpChallenge,
} from "../services/otp.js";

export function createAuthRouter({
    otpIpLimiter = createRateLimiter({
        windowMs: 15 * 60_000,
        max: 25,
        message: "Too many OTP requests from this network. Try again later.",
    }),
    otpPhoneLimiter = createRateLimiter({
        windowMs: 15 * 60_000,
        max: 6,
        keyGenerator: (req) => {
            const { countryCode = "+1", phone = "" } = req.body || {};
            return normalizePhone(countryCode, phone) || req.ip || "unknown";
        },
        message: "Too many verification codes requested for this phone number.",
    }),
    authVerifyLimiter = createRateLimiter({
        windowMs: 15 * 60_000,
        max: 30,
        message: "Too many authentication attempts. Please wait and try again.",
    }),
} = {}) {
    const router = express.Router();

    router.post(
        "/request-otp",
        otpIpLimiter,
        otpPhoneLimiter,
        async (req, res) => {
            const { countryCode = "+1", phone, mode = "login" } = req.body || {};
            const normalized = normalizePhone(countryCode, phone);
            if (!normalized) {
                res.status(400).json({ error: "Enter a valid phone number" });
                return;
            }

            const existing = await findUserByPhone(normalized);
            if (mode === "login" && !existing) {
                res.status(404).json({
                    error: "No account found for this phone number. Please create an account.",
                });
                return;
            }
            if (mode === "register" && existing) {
                res.status(409).json({
                    error: "An account already exists for this phone number. Please log in.",
                });
                return;
            }

            const issued = await issueOtpChallenge(normalized);
            if (!issued.ok) {
                if (issued.retryAfterSeconds) {
                    res.setHeader(
                        "Retry-After",
                        String(issued.retryAfterSeconds)
                    );
                }
                res.status(issued.status || 429).json({ error: issued.error });
                return;
            }

            res.json({
                sent: true,
                phone: normalized,
                expiresInSeconds: Math.floor(config.otpTtlMs / 1000),
                ...(issued.demoCode ? { demoCode: issued.demoCode } : {}),
            });
        }
    );

    router.post("/login", authVerifyLimiter, async (req, res) => {
        const { countryCode = "+1", phone, code } = req.body || {};
        const normalized = normalizePhone(countryCode, phone);
        if (!normalized) {
            res.status(400).json({ error: "Enter a valid phone number" });
            return;
        }

        const user = await findUserByPhone(normalized);
        if (!user) {
            res.status(404).json({
                error: "No account found for this phone number",
            });
            return;
        }

        const check = await verifyOtpChallenge(normalized, code);
        if (!check.ok) {
            res.status(401).json({ error: check.error });
            return;
        }

        const { token } = await createSession(user.id, req);
        const freshUser = await findUserByPhone(normalized);
        setSessionCookie(req, res, token);
        res.json({ user: toPublicUser(freshUser || user), token });
    });

    router.post("/register/verify-otp", authVerifyLimiter, async (req, res) => {
        const { countryCode = "+1", phone, code } = req.body || {};
        const normalized = normalizePhone(countryCode, phone);
        if (!normalized) {
            res.status(400).json({ error: "Enter a valid phone number" });
            return;
        }

        if (await findUserByPhone(normalized)) {
            res.status(409).json({ error: "Phone number is already registered" });
            return;
        }

        const check = await verifyOtpChallenge(normalized, code);
        if (!check.ok) {
            res.status(401).json({ error: check.error });
            return;
        }

        const registrationToken = signToken(
            { type: "registration", phone: normalized },
            15 * 60 * 1000
        );
        res.json({ verified: true, phone: normalized, registrationToken });
    });

    router.get("/check-username", async (req, res) => {
        const raw =
            typeof req.query.username === "string" ? req.query.username : "";
        const clean = sanitizeUsername(raw);
        if (clean.length < 3 || clean.length > 24) {
            res.json({
                available: false,
                username: clean,
                reason: "Must be 3–24 characters",
            });
            return;
        }
        res.json({
            available: await isUsernameAvailable(clean),
            username: clean,
        });
    });

    router.post("/register/complete", authVerifyLimiter, async (req, res) => {
        const { registrationToken, fullName, username } = req.body || {};
        const regPayload = verifyToken(registrationToken);
        if (!regPayload || regPayload.type !== "registration" || !regPayload.phone) {
            res.status(401).json({
                error: "Registration session expired. Please verify your phone again.",
            });
            return;
        }

        if (await findUserByPhone(regPayload.phone)) {
            res.status(409).json({
                error: "Account already exists for this phone number",
            });
            return;
        }

        const name = typeof fullName === "string" ? fullName.trim() : "";
        if (name.length < 2) {
            res.status(400).json({
                error: "Full name must be at least 2 characters",
            });
            return;
        }

        const cleanUsername = sanitizeUsername(username);
        if (!(await isUsernameAvailable(cleanUsername))) {
            res.status(409).json({
                error: "Username must be 3–24 characters and not already taken",
            });
            return;
        }

        const created = await createUser({
            phone: regPayload.phone,
            name,
            username: cleanUsername,
        });
        if (created.error) {
            res.status(409).json({ error: created.error });
            return;
        }

        const { token } = await createSession(created.user.id, req);
        setSessionCookie(req, res, token);
        res.status(201).json({
            user: toPublicUser({ ...created.user, activeSessionsCount: 1 }),
            token,
        });
    });

    router.get("/me", requireAuth, (req, res) => {
        res.json({ user: toPublicUser(req.user) });
    });

    router.patch("/me", requireAuth, async (req, res) => {
        const {
            name,
            username,
            bio,
            avatar,
            appearance,
            readReceipts,
            messagePreviews,
        } = req.body || {};
        const result = await updateUser(req.user.id, {
            name,
            username,
            bio,
            avatar,
            appearance,
            readReceipts,
            messagePreviews,
        });
        if (!result) {
            res.status(404).json({ error: "User not found" });
            return;
        }
        if (result.error) {
            const status = result.error.includes("taken") ? 409 : 400;
            res.status(status).json({ error: result.error });
            return;
        }
        res.json({ user: toPublicUser(result.user) });
    });

    router.post("/logout", async (req, res) => {
        const token = extractToken(req);
        const payload = verifyToken(token);
        if (payload) {
            await revokeToken(payload);
        }
        clearSessionCookie(res);
        res.json({ ok: true });
    });

    router.get("/sessions", requireAuth, async (req, res) => {
        const sessions = await listUserSessions(
            req.user.id,
            req.tokenPayload?.jti
        );
        res.json({ sessions });
    });

    router.delete("/sessions/:id", requireAuth, async (req, res) => {
        const revoked = await revokeSession(req.params.id, req.user.id);
        if (!revoked) {
            res.status(404).json({ error: "Session not found" });
            return;
        }
        res.json({ ok: true });
    });

    router.post("/sessions/revoke-others", requireAuth, async (req, res) => {
        const revokedCount = await revokeOtherSessions(
            req.user.id,
            req.tokenPayload?.jti
        );
        res.json({ ok: true, revokedCount });
    });

    return router;
}
