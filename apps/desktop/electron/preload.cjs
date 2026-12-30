const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("kryptDesktop", {
    isDesktop: true,
    platform: process.platform,
    setUnreadCount(count) {
        const clean = Math.max(0, Math.floor(Number(count) || 0));
        ipcRenderer.send("krypt:unread-count", clean);
    },
    focusWindow() {
        ipcRenderer.send("krypt:focus-window");
    },
    openExternal(url) {
        return ipcRenderer.invoke("krypt:open-external", url);
    },
    consumePendingDeepLink() {
        return ipcRenderer.invoke("krypt:consume-deep-link");
    },
    onDeepLink(listener) {
        if (typeof listener !== "function") return () => {};
        const handler = (_event, payload) => {
            listener(payload);
        };
        ipcRenderer.on("krypt:deep-link", handler);
        return () => {
            ipcRenderer.removeListener("krypt:deep-link", handler);
        };
    },
});
