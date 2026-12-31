"use client";

import React from "react";
import { Check, Clock, MessageSquare, UserPlus, X } from "lucide-react";
import { DiscoverContact } from "../types";
import { InkAvatar, InkBadge, InkButton } from "./InkPrimitives";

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

  return (
    <div
      className="rounded-2xl ink-border ink-shadow-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-transform hover:-translate-y-0.5"
      style={{ background: "var(--ink-surface-lowest)" }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <InkAvatar
          name={contact.name}
          avatar={contact.avatar}
          online={contact.online}
          size="lg"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-display font-extrabold text-base truncate">
              {contact.name}
            </span>
            {status === "connected" ? (
              <InkBadge tone="success">Friend</InkBadge>
            ) : status === "incoming_pending" ? (
              <InkBadge tone="secondary">Wants to connect</InkBadge>
            ) : status === "outgoing_pending" ? (
              <InkBadge tone="warning">Pending</InkBadge>
            ) : null}
          </div>
          <div className="text-xs font-bold text-[var(--ink-primary)] truncate">
            @{contact.username}
          </div>
          {contact.bio ? (
            <p className="text-xs opacity-75 mt-1 line-clamp-2">{contact.bio}</p>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {status === "connected" ? (
          <InkButton
            variant="primary"
            size="sm"
            loading={busy}
            onClick={onOpenChat}
          >
            <MessageSquare className="h-4 w-4" />
            Message
          </InkButton>
        ) : status === "outgoing_pending" && contact.pendingRequestId ? (
          <InkButton
            variant="outline"
            size="sm"
            loading={busy}
            onClick={() => onCancelRequest(contact.pendingRequestId!)}
          >
            <Clock className="h-4 w-4" />
            Cancel
          </InkButton>
        ) : status === "incoming_pending" && contact.pendingRequestId ? (
          <>
            <InkButton
              variant="primary"
              size="sm"
              loading={busy}
              onClick={() => onRespond(contact.pendingRequestId!, "accept")}
            >
              <Check className="h-4 w-4" />
              Accept
            </InkButton>
            <InkButton
              variant="outline"
              size="sm"
              loading={busy}
              onClick={() => onRespond(contact.pendingRequestId!, "decline")}
            >
              <X className="h-4 w-4" />
            </InkButton>
          </>
        ) : (
          <InkButton
            variant="secondary"
            size="sm"
            loading={busy}
            onClick={onSendRequest}
          >
            <UserPlus className="h-4 w-4" />
            Add Friend
          </InkButton>
        )}
      </div>
    </div>
  );
}
