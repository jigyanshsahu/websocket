export function parseKryptDeepLink(rawUrl) {
    if (typeof rawUrl !== "string") return null;
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;

    let parsed;
    try {
        parsed = new URL(trimmed);
    } catch {
        return null;
    }

    if (parsed.protocol === "krypt:") {
        const host = parsed.hostname.toLowerCase();
        const pathPart = parsed.pathname.replace(/^\/+|\/+$/g, "");

        if (host === "connect") {
            const rawHandle =
                parsed.searchParams.get("username") ||
                parsed.searchParams.get("connect") ||
                parsed.searchParams.get("u") ||
                pathPart;
            const username = String(rawHandle || "")
                .trim()
                .replace(/^@+/, "")
                .toLowerCase();
            if (!username || username.length > 64) return null;
            return { kind: "connect", username };
        }

        if (host === "chat" && pathPart) {
            return { kind: "chat", conversationId: pathPart.slice(0, 128) };
        }

        if (host === "discover") {
            return { kind: "discover" };
        }

        if (host === "settings") {
            return { kind: "settings" };
        }

        return null;
    }

    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        const connectParam = parsed.searchParams.get("connect");
        if (connectParam && connectParam.trim()) {
            const username = connectParam.trim().replace(/^@+/, "").toLowerCase();
            if (!username || username.length > 64) return null;
            return { kind: "connect", username };
        }
    }

    return null;
}

export function extractDeepLinkFromArgv(argv = []) {
    if (!Array.isArray(argv)) return null;
    for (const arg of argv) {
        if (typeof arg === "string" && arg.toLowerCase().startsWith("krypt://")) {
            const parsed = parseKryptDeepLink(arg);
            if (parsed) return parsed;
        }
    }
    return null;
}
