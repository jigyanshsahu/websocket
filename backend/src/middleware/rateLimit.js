export function createRateLimiter({
    windowMs = 60_000,
    max = 60,
    keyGenerator = (req) => req.ip || "unknown",
    message = "Too many requests. Please try again shortly.",
} = {}) {
    const buckets = new Map();

    const sweep = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of buckets.entries()) {
            if (now >= entry.resetAt) {
                buckets.delete(key);
            }
        }
    }, Math.max(windowMs, 30_000));
    sweep.unref();

    function consume(key) {
        const now = Date.now();
        let entry = buckets.get(key);
        if (!entry || now >= entry.resetAt) {
            entry = { count: 0, resetAt: now + windowMs };
            buckets.set(key, entry);
        }
        entry.count += 1;
        const remaining = Math.max(0, max - entry.count);
        const retryAfterSec = Math.max(
            1,
            Math.ceil((entry.resetAt - now) / 1000)
        );
        return {
            allowed: entry.count <= max,
            remaining,
            retryAfterSec,
            resetAt: entry.resetAt,
        };
    }

    function middleware(req, res, next) {
        const key = String(keyGenerator(req) || "unknown");
        const result = consume(key);
        res.setHeader("X-RateLimit-Limit", String(max));
        res.setHeader("X-RateLimit-Remaining", String(result.remaining));
        if (!result.allowed) {
            res.setHeader("Retry-After", String(result.retryAfterSec));
            res.status(429).json({
                error: message,
                retryAfterSeconds: result.retryAfterSec,
            });
            return;
        }
        next();
    }

    middleware.consume = consume;
    middleware.reset = () => buckets.clear();
    return middleware;
}

export function createSocketRateLimiter({
    windowMs = 10_000,
    maxEvents = 40,
} = {}) {
    let count = 0;
    let resetAt = Date.now() + windowMs;

    return function allowEvent() {
        const now = Date.now();
        if (now >= resetAt) {
            count = 0;
            resetAt = now + windowMs;
        }
        count += 1;
        return count <= maxEvents;
    };
}
