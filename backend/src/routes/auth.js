import express from "express";
import { config } from "../config.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import {
    clearSessionCookie,
    createSession,
    createUser,
    extractToken,
    findUserByEmail,
    findUserByPhone,
    isUsernameAvailable,
    listUserSessions,
    normalizeEmail,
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
    deleteAvatarFromCloudinary,
    uploadAvatarToCloudinary,
} from "../services/cloudinary.js";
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
            const { countryCode = "+1", phone = "", email = "" } = req.body || {};
            return (
                normalizeEmail(email) ||
                normalizePhone(countryCode, phone) ||
                req.ip ||
                "unknown"
            );
        },
        message: "Too many verification codes requested for this contact.",
    }),
    authVerifyLimiter = createRateLimiter({
        windowMs: 15 * 60_000,
        max: 30,
        message: "Too many authentication attempts. Please wait and try again.",
    }),
} = {}) {
    const router = express.Router();

    function resolveTarget(body = {}) {
        if (body.email !== undefined && String(body.email).trim() !== "") {
            const email = normalizeEmail(body.email);
            if (!email) {
                return { error: "Enter a valid email address" };
            }
            return { channel: "email", target: email };
        }
        const normalized = normalizePhone(body.countryCode || "+1", body.phone);
        if (!normalized) {
            return { error: "Enter a valid phone number or email address" };
        }
        return { channel: "phone", target: normalized };
    }

    router.post(
        "/request-otp",
        otpIpLimiter,
        otpPhoneLimiter,
        async (req, res) => {
            const { mode = "login" } = req.body || {};
            const resolved = resolveTarget(req.body);
            if (resolved.error) {
                res.status(400).json({ error: resolved.error });
                return;
            }

            const { channel, target } = resolved;
            const existing =
                channel === "email"
                    ? await findUserByEmail(target)
                    : await findUserByPhone(target);

            if (mode === "login" && !existing) {
                res.status(404).json({
                    error:
                        channel === "email"
                            ? "No account found for this email. Please create an account."
                            : "No account found for this phone number. Please create an account.",
                });
                return;
            }
            if (mode === "register" && existing) {
                res.status(409).json({
                    error:
                        channel === "email"
                            ? "An account already exists for this email. Please log in."
                            : "An account already exists for this phone number. Please log in.",
                });
                return;
            }

            let issued;
            try {
                issued = await issueOtpChallenge(target, { channel });
            } catch (err) {
                res.status(502).json({
                    error:
                        err instanceof Error
                            ? err.message
                            : "Failed to deliver verification code",
                });
                return;
            }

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
                channel,
                ...(channel === "email" ? { email: target } : { phone: target }),
                expiresInSeconds: Math.floor(config.otpTtlMs / 1000),
                ...(issued.demoCode ? { demoCode: issued.demoCode } : {}),
            });
        }
    );

    router.post("/login", authVerifyLimiter, async (req, res) => {
        const { code } = req.body || {};
        const resolved = resolveTarget(req.body);
        if (resolved.error) {
            res.status(400).json({ error: resolved.error });
            return;
        }

        const { channel, target } = resolved;
        const user =
            channel === "email"
                ? await findUserByEmail(target)
                : await findUserByPhone(target);
        if (!user) {
            res.status(404).json({
                error:
                    channel === "email"
                        ? "No account found for this email address"
                        : "No account found for this phone number",
            });
            return;
        }

        const check = await verifyOtpChallenge(target, code, config, {
            channel,
        });
        if (!check.ok) {
            res.status(401).json({ error: check.error });
            return;
        }

        const { token } = await createSession(user.id, req);
        const freshUser =
            channel === "email"
                ? await findUserByEmail(target)
                : await findUserByPhone(target);
        setSessionCookie(req, res, token);
        res.json({ user: toPublicUser(freshUser || user), token });
    });

    router.post("/register/verify-otp", authVerifyLimiter, async (req, res) => {
        const { code } = req.body || {};
        const resolved = resolveTarget(req.body);
        if (resolved.error) {
            res.status(400).json({ error: resolved.error });
            return;
        }

        const { channel, target } = resolved;
        const existing =
            channel === "email"
                ? await findUserByEmail(target)
                : await findUserByPhone(target);
        if (existing) {
            res.status(409).json({
                error:
                    channel === "email"
                        ? "Email address is already registered"
                        : "Phone number is already registered",
            });
            return;
        }

        const check = await verifyOtpChallenge(target, code, config, {
            channel,
        });
        if (!check.ok) {
            res.status(401).json({ error: check.error });
            return;
        }

        const registrationToken = signToken(
            {
                type: "registration",
                ...(channel === "email" ? { email: target } : { phone: target }),
            },
            15 * 60 * 1000
        );
        res.json({
            verified: true,
            channel,
            ...(channel === "email" ? { email: target } : { phone: target }),
            registrationToken,
        });
    });

    router.get("/check-username", authVerifyLimiter, async (req, res) => {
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
        if (
            !regPayload ||
            regPayload.type !== "registration" ||
            (!regPayload.phone && !regPayload.email)
        ) {
            res.status(401).json({
                error: "Registration session expired. Please verify your contact again.",
            });
            return;
        }

        if (
            (regPayload.phone && (await findUserByPhone(regPayload.phone))) ||
            (regPayload.email && (await findUserByEmail(regPayload.email)))
        ) {
            res.status(409).json({
                error: "Account already exists for this contact",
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
            email: regPayload.email,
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

    router.post(
        "/me/avatar",
        requireAuth,
        express.raw({
            type: [
                "image/jpeg",
                "image/png",
                "image/webp",
                "image/gif",
                "application/octet-stream",
            ],
            limit: config.avatarMaxBytes,
        }),
        async (req, res) => {
            try {
                const uploaded = await uploadAvatarToCloudinary({
                    userId: req.user.id,
                    buffer: req.body,
                });
                const updated = await updateUser(req.user.id, {
                    avatar: uploaded.url,
                });
                if (!updated || updated.error) {
                    res.status(updated?.error ? 400 : 404).json({
                        error: updated?.error || "User not found",
                    });
                    return;
                }
                res.json({
                    user: toPublicUser(updated.user),
                    avatarUrl: uploaded.url,
                });
            } catch (err) {
                const status = err?.statusCode || 500;
                res.status(status).json({
                    error: err?.message || "Failed to upload profile picture",
                });
            }
        }
    );

    router.delete("/me/avatar", requireAuth, async (req, res) => {
        const updated = await updateUser(req.user.id, { avatar: "" });
        if (!updated) {
            res.status(404).json({ error: "User not found" });
            return;
        }
        void deleteAvatarFromCloudinary({ userId: req.user.id });
        res.json({ user: toPublicUser(updated.user) });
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
