import { config } from "./config.js";

const LEVELS = {
    debug: 10,
    info: 20,
    warn: 30,
    error: 40,
};

const SENSITIVE_KEYS = new Set([
    "token",
    "registrationtoken",
    "authorization",
    "cookie",
    "secret",
    "authsecret",
    "password",
    "smtppass",
    "resendapikey",
    "groqapikey",
    "cloudinaryapisecret",
    "cloudinaryapikey",
    "code",
    "democode",
    "otp",
    "credential",
    "codehash",
]);

export function maskPhone(phone) {
    const str = String(phone || "");
    if (str.length <= 6) return "***";
    return `${str.slice(0, 4)}***${str.slice(-4)}`;
}

export function maskEmail(email) {
    const str = String(email || "").trim();
    const at = str.indexOf("@");
    if (at <= 1) return "***";
    const local = str.slice(0, at);
    return `${local.slice(0, Math.min(2, local.length))}***@${str.slice(at + 1)}`;
}

export function redactValue(value, depth = 0) {
    if (depth > 5 || value === null || value === undefined) return value;
    if (Array.isArray(value)) {
        return value.map((item) => redactValue(item, depth + 1));
    }
    if (value instanceof Error) {
        return {
            name: value.name,
            message: value.message,
        };
    }
    if (typeof value === "object") {
        const out = {};
        for (const [k, v] of Object.entries(value)) {
            const lower = k.toLowerCase();
            if (SENSITIVE_KEYS.has(lower)) {
                out[k] = "[REDACTED]";
            } else if (lower === "phone" && typeof v === "string") {
                out[k] = maskPhone(v);
            } else if (lower === "email" && typeof v === "string") {
                out[k] = maskEmail(v);
            } else {
                out[k] = redactValue(v, depth + 1);
            }
        }
        return out;
    }
    return value;
}

function shouldLog(level) {
    const threshold = LEVELS[config.logLevel] ?? LEVELS.info;
    return (LEVELS[level] ?? LEVELS.info) >= threshold;
}

function writeLog(level, msg, meta = {}) {
    if (!shouldLog(level)) return;
    const entry = {
        timestamp: new Date().toISOString(),
        level,
        msg,
        ...redactValue(meta),
    };
    const line = JSON.stringify(entry);
    if (level === "error") {
        console.error(line);
    } else if (level === "warn") {
        console.warn(line);
    } else {
        console.log(line);
    }
}

export const logger = {
    debug(msg, meta) {
        writeLog("debug", msg, meta);
    },
    info(msg, meta) {
        writeLog("info", msg, meta);
    },
    warn(msg, meta) {
        writeLog("warn", msg, meta);
    },
    error(msg, meta) {
        writeLog("error", msg, meta);
    },
};
