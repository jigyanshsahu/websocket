"use client";

import React from "react";
import { Cookie } from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { InkButton } from "./InkPrimitives";

export function CookieBanner() {
  const cookieConsent = useAppStore((s) => s.cookieConsent);
  const setCookieConsent = useAppStore((s) => s.setCookieConsent);

  if (cookieConsent !== null) return null;

  return (
    <div className="fixed bottom-20 min-[900px]:bottom-5 right-4 left-4 min-[900px]:left-auto min-[900px]:max-w-md z-40">
      <div
        className="rounded-2xl ink-border ink-shadow-md p-4 flex flex-col gap-3"
        style={{ background: "var(--ink-surface-lowest)" }}
      >
        <div className="flex items-start gap-3">
          <div
            className="h-9 w-9 rounded-xl ink-border flex items-center justify-center text-white shrink-0"
            style={{ background: "var(--grad-primary)" }}
          >
            <Cookie className="h-4 w-4" />
          </div>
          <div>
            <p className="font-display font-bold text-sm">
              Session & Offline Vault Storage
            </p>
            <p className="text-xs opacity-80 mt-0.5 leading-relaxed">
              KRYPT stores essential cookies and encrypted IndexedDB caches
              locally so your messages and E2EE keys remain private on your
              device.
            </p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2">
          <InkButton
            variant="outline"
            size="sm"
            onClick={() => setCookieConsent("essential")}
          >
            Essential only
          </InkButton>
          <InkButton
            variant="primary"
            size="sm"
            onClick={() => setCookieConsent("accepted")}
          >
            Accept all
          </InkButton>
        </div>
      </div>
    </div>
  );
}
