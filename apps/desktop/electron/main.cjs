const fs = require("fs");
const path = require("path");
const {
    app,
    BrowserWindow,
    ipcMain,
    Menu,
    nativeImage,
    screen,
    session,
    shell,
    Tray,
} = require("electron");

const DESKTOP_ROOT = path.resolve(__dirname, "..");
const BACKEND_URL = (process.env.KRYPT_SERVER_URL || "http://localhost:3000").replace(
    /\/$/,
    ""
);
const DEV_URL_OVERRIDE = process.env.KRYPT_DESKTOP_URL || "";
const IS_SMOKE_TEST = process.argv.includes("--smoke-test");

let mainWindow = null;
let tray = null;
let loopbackHandle = null;
let appOrigin = "";
let isQuitting = false;
let unreadCount = 0;
let pendingDeepLink = null;
let deepLinkParser = null;
let securityHelpers = null;

function resolveAssetIconPath() {
    const candidates = [
        path.join(DESKTOP_ROOT, "assets", "icon.png"),
        path.resolve(
            DESKTOP_ROOT,
            "../mobile/assets/images/krypt-logo-dark.png"
        ),
    ];
    for (const candidate of candidates) {
        if (fs.existsSync(candidate)) return candidate;
    }
    return null;
}

function resolveStaticWebDir() {
    const candidates = [
        path.join(DESKTOP_ROOT, "web-dist"),
        path.resolve(DESKTOP_ROOT, "../mobile/dist"),
    ];
    for (const candidate of candidates) {
        if (fs.existsSync(path.join(candidate, "index.html"))) {
            return candidate;
        }
    }
    return candidates[1];
}

function updateTrayMenu() {
    if (!tray) return;
    const statusLabel =
        unreadCount > 0
            ? `KRYPT (${unreadCount} unread)`
            : "KRYPT — Connected";
    tray.setToolTip(statusLabel);

    const contextMenu = Menu.buildFromTemplate([
        { label: statusLabel, enabled: false },
        { type: "separator" },
        {
            label: "Show KRYPT",
            click: () => showAndFocusWindow(),
        },
        {
            label: "Discover / Scan QR",
            click: () => {
                showAndFocusWindow();
                dispatchDeepLink({ kind: "discover" });
            },
        },
        {
            label: "Settings",
            click: () => {
                showAndFocusWindow();
                dispatchDeepLink({ kind: "settings" });
            },
        },
        { type: "separator" },
        {
            label: "Quit KRYPT",
            click: () => {
                isQuitting = true;
                app.quit();
            },
        },
    ]);
    tray.setContextMenu(contextMenu);
}

function showAndFocusWindow() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!mainWindow.isVisible()) mainWindow.show();
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
}

function dispatchDeepLink(parsed) {
    if (!parsed) return;
    pendingDeepLink = parsed;
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
        mainWindow.webContents.send("krypt:deep-link", parsed);
    }
}

function createTray() {
    const iconPath = resolveAssetIconPath();
    if (!iconPath) return;
    try {
        const icon = nativeImage.createFromPath(iconPath);
        if (icon.isEmpty()) return;
        tray = new Tray(icon.resize({ width: 16, height: 16 }));
        tray.on("click", () => {
            if (!mainWindow || mainWindow.isDestroyed()) return;
            if (mainWindow.isVisible()) {
                mainWindow.hide();
            } else {
                showAndFocusWindow();
            }
        });
        tray.on("double-click", () => showAndFocusWindow());
        updateTrayMenu();
    } catch {
        // Tray unsupported in headless environments
    }
}

async function createMainWindow() {
    const { loadWindowState, saveWindowState } = await import("./windowState.mjs");
    securityHelpers = await import("./securityConfig.mjs");

    const stateFile = path.join(app.getPath("userData"), "window-state.json");
    const primaryWorkArea = screen.getPrimaryDisplay().workArea;
    const saved = loadWindowState(stateFile, primaryWorkArea);
    const iconPath = resolveAssetIconPath();

    mainWindow = new BrowserWindow({
        width: saved.width,
        height: saved.height,
        ...(saved.x !== undefined ? { x: saved.x } : {}),
        ...(saved.y !== undefined ? { y: saved.y } : {}),
        minWidth: 420,
        minHeight: 620,
        show: !IS_SMOKE_TEST,
        title: "KRYPT",
        backgroundColor: "#FBF8FC",
        ...(iconPath ? { icon: iconPath } : {}),
        autoHideMenuBar: true,
        webPreferences: securityHelpers.buildWebPreferences(
            path.join(__dirname, "preload.cjs")
        ),
    });

    if (saved.isMaximized && !IS_SMOKE_TEST) {
        mainWindow.maximize();
    }

    const persistBounds = () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        const isMaximized = mainWindow.isMaximized();
        const bounds = mainWindow.getNormalBounds();
        saveWindowState(stateFile, { ...bounds, isMaximized });
    };

    mainWindow.on("resize", persistBounds);
    mainWindow.on("move", persistBounds);
    mainWindow.on("close", (ev) => {
        persistBounds();
        if (!isQuitting && !IS_SMOKE_TEST && tray) {
            ev.preventDefault();
            mainWindow.hide();
        }
    });

    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (securityHelpers.isSafeExternalUrl(url)) {
            void shell.openExternal(url);
        }
        return { action: "deny" };
    });

    mainWindow.webContents.on("will-navigate", (ev, targetUrl) => {
        if (
            appOrigin &&
            !securityHelpers.isAllowedNavigationOrigin(targetUrl, appOrigin)
        ) {
            ev.preventDefault();
            if (securityHelpers.isSafeExternalUrl(targetUrl)) {
                void shell.openExternal(targetUrl);
            }
        }
    });

    await mainWindow.loadURL(appOrigin);
}

function registerIpcHandlers() {
    ipcMain.on("krypt:unread-count", (_ev, count) => {
        unreadCount = Math.max(0, Math.floor(Number(count) || 0));
        if (typeof app.setBadgeCount === "function") {
            try {
                app.setBadgeCount(unreadCount);
            } catch {
                // Ignore unsupported platforms
            }
        }
        if (
            process.platform === "win32" &&
            mainWindow &&
            !mainWindow.isDestroyed()
        ) {
            mainWindow.setTitle(
                unreadCount > 0 ? `KRYPT (${unreadCount})` : "KRYPT"
            );
        }
        updateTrayMenu();
    });

    ipcMain.on("krypt:focus-window", () => {
        showAndFocusWindow();
    });

    ipcMain.handle("krypt:open-external", (_ev, url) => {
        if (securityHelpers?.isSafeExternalUrl(url)) {
            return shell.openExternal(url).then(() => true).catch(() => false);
        }
        return false;
    });

    ipcMain.handle("krypt:consume-deep-link", () => {
        const current = pendingDeepLink;
        pendingDeepLink = null;
        return current;
    });
}

function setupPermissions() {
    const allowedPermissions = new Set([
        "media",
        "notifications",
        "clipboard-sanitized-write",
        "mediaKeySystem",
    ]);

    session.defaultSession.setPermissionRequestHandler(
        (webContents, permission, callback) => {
            const url = webContents.getURL();
            const originOk =
                appOrigin &&
                securityHelpers?.isAllowedNavigationOrigin(url, appOrigin);
            callback(Boolean(originOk && allowedPermissions.has(permission)));
        }
    );
}

async function bootstrap() {
    deepLinkParser = await import("./deepLink.mjs");

    const coldLink = deepLinkParser.extractDeepLinkFromArgv(process.argv);
    if (coldLink) {
        pendingDeepLink = coldLink;
    }

    if (!IS_SMOKE_TEST) {
        const gotLock = app.requestSingleInstanceLock();
        if (!gotLock) {
            app.quit();
            return;
        }
        app.on("second-instance", (_ev, commandLine) => {
            showAndFocusWindow();
            const parsed = deepLinkParser.extractDeepLinkFromArgv(commandLine);
            if (parsed) dispatchDeepLink(parsed);
        });
    }

    app.on("open-url", (ev, rawUrl) => {
        ev.preventDefault();
        const parsed = deepLinkParser?.parseKryptDeepLink(rawUrl);
        if (parsed) {
            showAndFocusWindow();
            dispatchDeepLink(parsed);
        }
    });

    await app.whenReady();

    if (process.defaultApp && process.argv.length >= 2) {
        app.setAsDefaultProtocolClient("krypt", process.execPath, [
            path.resolve(process.argv[1]),
        ]);
    } else {
        app.setAsDefaultProtocolClient("krypt");
    }

    if (DEV_URL_OVERRIDE) {
        appOrigin = DEV_URL_OVERRIDE.replace(/\/$/, "");
    } else {
        const { createDesktopLoopbackServer } = await import("./server.mjs");
        const staticDir = resolveStaticWebDir();
        loopbackHandle = await createDesktopLoopbackServer({
            staticDir,
            backendUrl: BACKEND_URL,
        });
        appOrigin = loopbackHandle.url;
    }

    registerIpcHandlers();
    await createMainWindow();
    setupPermissions();

    if (!IS_SMOKE_TEST) {
        createTray();
    } else {
        const title = mainWindow?.getTitle() || "KRYPT";
        console.log(
            JSON.stringify({
                smokeTest: true,
                origin: appOrigin,
                title,
            })
        );
        isQuitting = true;
        await loopbackHandle?.close();
        app.exit(0);
    }

    app.on("activate", () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            void createMainWindow();
        } else {
            showAndFocusWindow();
        }
    });
}

app.on("before-quit", () => {
    isQuitting = true;
    void loopbackHandle?.close();
});

app.on("window-all-closed", () => {
    if (IS_SMOKE_TEST || (!tray && process.platform !== "darwin")) {
        app.quit();
    }
});

void bootstrap().catch((err) => {
    console.error("KRYPT Desktop failed to start:", err);
    process.exit(1);
});
