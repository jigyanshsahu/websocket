"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  registerAppServiceWorker,
  subscribeNotificationNavigation,
} from "../services/notifications";
import { socketService } from "../services/socket";
import { useAppStore } from "../store/useAppStore";

export function ClientBootProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const appearance = useAppStore((s) => s.settings.appearance);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const authHydrated = useAppStore((s) => s.authHydrated);
  const pendingConnectUsername = useAppStore(
    (s) => s.pendingConnectUsername
  );

  const hydrateFromCookies = useAppStore((s) => s.hydrateFromCookies);
  const hydrateAuthSession = useAppStore((s) => s.hydrateAuthSession);
  const setPendingConnectUsername = useAppStore(
    (s) => s.setPendingConnectUsername
  );
  const setActiveChatId = useAppStore((s) => s.setActiveChatId);

  useEffect(() => {
    hydrateFromCookies();
    void hydrateAuthSession();
    void registerAppServiceWorker();
  }, [hydrateFromCookies, hydrateAuthSession]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.setAttribute("data-theme", appearance);
    document.documentElement.classList.toggle("dark", appearance === "dark");
  }, [appearance]);

  // Capture ?connect=@username QR deep link
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const connectParam = params.get("connect");
    if (connectParam) {
      const clean = connectParam.trim().replace(/^@/, "");
      if (clean) {
        setPendingConnectUsername(clean);
      }
      params.delete("connect");
      const nextQs = params.toString();
      const cleanUrl = `${window.location.pathname}${
        nextQs ? `?${nextQs}` : ""
      }${window.location.hash}`;
      window.history.replaceState({}, "", cleanUrl);
    }
  }, [setPendingConnectUsername]);

  // Auto-route pending ?connect= once authenticated
  useEffect(() => {
    if (authHydrated && isAuthenticated && pendingConnectUsername) {
      router.push("/discover");
    }
  }, [authHydrated, isAuthenticated, pendingConnectUsername, router]);

  // Track browser visibility for server smart Web Push suppression
  useEffect(() => {
    if (typeof document === "undefined") return;
    const syncVisibility = () => {
      socketService.sendAppState(document.visibilityState === "visible");
    };
    document.addEventListener("visibilitychange", syncVisibility);
    return () => {
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, []);

  // Service worker notification click routing
  useEffect(() => {
    return subscribeNotificationNavigation((data) => {
      if (data.conversationId) {
        setActiveChatId(data.conversationId);
        router.push(
          typeof window !== "undefined" && window.innerWidth < 900
            ? `/chats/${encodeURIComponent(data.conversationId)}`
            : "/chats"
        );
      } else if (data.type === "connection") {
        router.push("/discover");
      } else {
        router.push("/chats");
      }
    });
  }, [router, setActiveChatId]);

  return <>{children}</>;
}
