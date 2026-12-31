"use client";

import React from "react";
import { Lock, Users } from "lucide-react";
import { Conversation } from "../types";
import { InkAvatar } from "./InkPrimitives";

function formatShortTime(ts?: string): string {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function ConversationRow({
  conversation,
  active,
  onClick,
}: {
  conversation: Conversation;
  active: boolean;
  onClick: () => void;
}) {
  const isGroup = Boolean(conversation.isGroup);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left px-3 py-2.5 rounded-2xl flex items-center gap-3 transition-all cursor-pointer ${
        active
          ? "ink-border ink-shadow-sm"
          : "border border-transparent hover:bg-black/5 dark:hover:bg-white/5"
      }`}
      style={
        active
          ? { background: "var(--grad-highlight)" }
          : undefined
      }
    >
      <InkAvatar
        name={conversation.name}
        avatar={conversation.avatar}
        online={!isGroup && conversation.online}
        isGroup={isGroup}
        size="md"
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-display font-bold text-sm truncate">
              {conversation.name}
            </span>
            {isGroup ? (
              <Users className="h-3.5 w-3.5 opacity-60 shrink-0" />
            ) : null}
          </div>
          <span className="text-[11px] font-semibold opacity-65 shrink-0">
            {formatShortTime(conversation.timestamp)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 mt-0.5">
          <p className="text-xs truncate opacity-75 flex items-center gap-1">
            {conversation.isTyping ? (
              <span className="font-bold text-[var(--ink-secondary)]">
                typing...
              </span>
            ) : conversation.latestEnvelope && !conversation.lastMessage ? (
              <>
                <Lock className="h-3 w-3 shrink-0" />
                <span>Encrypted message</span>
              </>
            ) : (
              conversation.lastMessage || "Start a private conversation"
            )}
          </p>

          {(conversation.unreadCount || (conversation.unread ? 1 : 0)) > 0 ? (
            <span
              className="min-w-5 h-5 px-1.5 rounded-full text-[10px] font-extrabold text-white border border-[var(--ink-border)] flex items-center justify-center shrink-0"
              style={{ background: "var(--grad-secondary)" }}
            >
              {(conversation.unreadCount || 1) > 99
                ? "99+"
                : conversation.unreadCount || 1}
            </span>
          ) : null}
        </div>
      </div>
    </button>
  );
}
