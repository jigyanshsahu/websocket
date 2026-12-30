export function buildWebPreferences(preloadPath) {
    return {
        preload: preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        spellcheck: true,
    };
}

export function isAllowedNavigationOrigin(targetUrl, appOrigin) {
    if (typeof targetUrl !== "string" || typeof appOrigin !== "string") {
        return false;
    }
    try {
        const target = new URL(targetUrl);
        const app = new URL(appOrigin);
        return target.origin === app.origin;
    } catch {
        return false;
    }
}

export function isSafeExternalUrl(rawUrl) {
    if (typeof rawUrl !== "string") return false;
    try {
        const parsed = new URL(rawUrl.trim());
        return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
        return false;
    }
}
