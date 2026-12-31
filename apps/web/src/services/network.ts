type NetworkListener = (online: boolean) => void;

class NetworkMonitor {
  private online: boolean;
  private listeners = new Set<NetworkListener>();
  private initialized = false;

  constructor() {
    this.online = this.readBrowserOnlineFlag();
    this.initListeners();
  }

  private readBrowserOnlineFlag(): boolean {
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.onLine === "boolean"
    ) {
      return navigator.onLine;
    }
    return true;
  }

  private initListeners() {
    if (this.initialized) return;
    this.initialized = true;

    if (typeof window !== "undefined") {
      window.addEventListener("online", () => {
        this.setOnline(true);
      });
      window.addEventListener("offline", () => {
        this.setOnline(false);
      });
    }
  }

  isOnline(): boolean {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return false;
    }
    return this.online;
  }

  setOnline(next: boolean) {
    const effective =
      next && !(typeof navigator !== "undefined" && navigator.onLine === false);
    if (this.online === effective) return;
    this.online = effective;
    this.listeners.forEach((cb) => {
      try {
        cb(effective);
      } catch {
        // Isolate subscriber errors
      }
    });
  }

  subscribe(listener: NetworkListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const networkMonitor = new NetworkMonitor();
