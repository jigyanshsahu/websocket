"use client";

import { Check, Clock, MessageSquare, UserPlus, Users, X } from "lucide-react";
import { DiscoverContact } from "../types";
import { InkAvatar } from "./InkPrimitives";

export function ContactCard({
  contact,
  onSendRequest,
  onCancelRequest,
  onRespond,
  onOpenChat,
  busy = false,
}: {
  contact: DiscoverContact;
  onSendRequest: () => void;
  onCancelRequest: (requestId: string) => void;
  onRespond: (requestId: string, action: "accept" | "decline") => void;
  onOpenChat: () => void;
  busy?: boolean;
}) {
  const status = contact.connectionStatus || "none";
  const cleanHandle = (contact.username || "").replace(/^@+/, "");

  return (
    <article className="bg-[var(--ink-surface-low)] hover:bg-[var(--ink-surface-container)] rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors duration-150">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="relative shrink-0">
            <InkAvatar
              name={contact.name}
              avatar={contact.avatar}
              online={false}
              size="lg"
            />
            <span
              className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full ring-2 ring-[var(--ink-surface-low)] ${
                contact.online
                  ? "bg-[var(--ink-secondary-container)]"
                  : "bg-[var(--ink-primary-container)]"
              }`}
            />
          </div>
          <div className="min-w-0">
            <h3 className="font-display font-bold text-[17px] leading-tight text-[var(--ink-on-surface)] truncate">
              {contact.name}
            </h3>
            <p className="text-xs font-medium text-[var(--ink-on-surface-variant)] truncate mt-0.5">
              @{cleanHandle}
            </p>
            {contact.bio ? (
              <p className="text-xs text-[var(--ink-on-surface-variant)]/80 line-clamp-1 mt-1">
                {contact.bio}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 pt-1 flex-wrap">
        {status === "connected" ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--ink-primary-fixed)] text-[var(--ink-on-primary-fixed-variant)] font-display font-bold text-[11px]">
            <Users className="h-3 w-3" />
            Friend
          </span>
        ) : status === "incoming_pending" ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--ink-secondary-fixed)] text-[var(--ink-on-secondary-fixed)] font-display font-bold text-[11px]">
            Wants to connect
          </span>
        ) : status === "outgoing_pending" ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--ink-tertiary-fixed)] text-[var(--ink-on-tertiary-fixed-variant)] font-display font-bold text-[11px]">
            Request sent
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--ink-primary-fixed)] text-[var(--ink-on-primary-fixed-variant)] font-display font-bold text-[11px]">
            <Users className="h-3 w-3" />
            {contact.online ? "Online now" : "On KRYPT"}
          </span>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          {status === "connected" ? (
            <button
              type="button"
              disabled={busy}
              onClick={onOpenChat}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--ink-primary-container)] text-white hover:bg-[var(--ink-primary)] disabled:opacity-50 font-display font-bold text-xs transition-colors cursor-pointer"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Message</span>
            </button>
          ) : status === "outgoing_pending" && contact.pendingRequestId ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => onCancelRequest(contact.pendingRequestId!)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--ink-surface-lowest)] text-[var(--ink-on-surface-variant)] hover:bg-[var(--ink-surface-high)] disabled:opacity-50 font-display font-bold text-xs transition-colors cursor-pointer"
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Cancel</span>
            </button>
          ) : status === "incoming_pending" && contact.pendingRequestId ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => onRespond(contact.pendingRequestId!, "accept")}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-[var(--ink-primary-container)] text-white hover:bg-[var(--ink-primary)] disabled:opacity-50 font-display font-bold text-xs transition-colors cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Accept</span>
              </button>
              <button
                type="button"
                disabled={busy}
                aria-label="Decline request"
                onClick={() => onRespond(contact.pendingRequestId!, "decline")}
                className="h-8 w-8 rounded-full bg-[var(--ink-surface-lowest)] text-[var(--ink-on-surface-variant)] hover:bg-[var(--ink-tertiary-fixed)] hover:text-[var(--ink-tertiary)] flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={onSendRequest}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--ink-primary-container)] text-white hover:bg-[var(--ink-primary)] disabled:opacity-50 font-display font-bold text-xs transition-colors cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
