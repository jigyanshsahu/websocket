"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  MessageSquarePlus,
  QrCode,
  Search,
  Users,
  X,
} from "lucide-react";
import { useAppStore } from "../store/useAppStore";
import { OfflineMessageSearchHit } from "../types";
import { ConversationRow } from "./ConversationRow";
import {
  InkAvatar,
  InkBadge,
  InkButton,
  InkModal,
} from "./InkPrimitives";
import { QrFriendModal } from "./QrFriendModal";

function buildGreetingKicker(): string {
  const now = new Date();
  const h = now.getHours();
  const period = h < 12 ? "GOOD MORNING" : h < 18 ? "GOOD AFTERNOON" : "GOOD EVENING";
  const dateLabel = now
    .toLocaleDateString("en-US", { month: "short", day: "numeric" })
    .toUpperCase();
  return `${period} — ${dateLabel}`;
}

export function ConversationsListPane({
  selectedChatId,
  onSelectChat,
}: {
  selectedChatId: string | null;
  onSelectChat: (chatId: string) => void;
}) {
  const conversations = useAppStore((s) => s.conversations);
  const discoverContacts = useAppStore((s) => s.discoverContacts);
  const createGroup = useAppStore((s) => s.createGroup);
  const searchOfflineMessages = useAppStore((s) => s.searchOfflineMessages);
  const setHighlightedMessageId = useAppStore((s) => s.setHighlightedMessageId);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "unread" | "groups" | "direct">(
    "all"
  );
  const [messageHits, setMessageHits] = useState<OfflineMessageSearchHit[]>([]);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  const [groupTitle, setGroupTitle] = useState("");
  const [groupDesc, setGroupDesc] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupErr, setGroupErr] = useState("");

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setMessageHits([]);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      void searchOfflineMessages(q, { limit: 15 }).then((hits) => {
        if (active) setMessageHits(hits);
      });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, searchOfflineMessages]);

  const filteredConversations = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations.filter((c) => {
      if (filter === "unread" && !(c.unreadCount || c.unread)) return false;
      if (filter === "groups" && !c.isGroup) return false;
      if (filter === "direct" && c.isGroup) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q) ||
        c.lastMessage.toLowerCase().includes(q)
      );
    });
  }, [conversations, filter, query]);

  const friendsList = useMemo(
    () =>
      discoverContacts.filter(
        (c) => (c.connectionStatus || "none") === "connected"
      ),
    [discoverContacts]
  );

  const toggleMember = (id: string) => {
    setSelectedMembers((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setGroupErr("");
    if (!groupTitle.trim()) {
      setGroupErr("Please enter a group name.");
      return;
    }
    setCreatingGroup(true);
    const res = await createGroup({
      title: groupTitle.trim(),
      description: groupDesc.trim() || undefined,
      memberIds: selectedMembers,
    });
    setCreatingGroup(false);
    if (res.ok && res.conversationId) {
      setGroupTitle("");
      setGroupDesc("");
      setSelectedMembers([]);
      setGroupModalOpen(false);
      onSelectChat(res.conversationId);
    } else {
      setGroupErr(res.error || "Could not create group");
    }
  };

  return (
    <div className="h-full flex flex-col bg-[var(--ink-surface)] border-r border-[var(--ink-outline-variant)]/40">
      {/* Stitch Header */}
      <div className="px-5 pt-6 pb-4 flex items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-[28px] leading-tight font-bold tracking-[-0.01em] text-[var(--ink-on-surface)]">
            <span className="min-[900px]:hidden">Chats.</span>
            <span className="hidden min-[900px]:inline">Conversations.</span>
          </h1>
          <p className="text-xs font-medium text-[var(--ink-on-surface-variant)]">
            <span className="min-[900px]:hidden text-[var(--ink-secondary)] font-bold">
              {buildGreetingKicker()},{" "}
            </span>
            {conversations.length} active thread
            {conversations.length === 1 ? "" : "s"} (E2EE)
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            title="QR Add Friend"
            className="h-9 w-9 rounded-full bg-[var(--ink-surface-low)] text-[var(--ink-on-surface-variant)] hover:bg-[var(--ink-surface-container)] flex items-center justify-center transition-colors cursor-pointer"
          >
            <QrCode className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setGroupModalOpen(true)}
            title="New Group Chat"
            aria-label="New Group Chat"
            className="h-10 w-10 rounded-full bg-[var(--ink-secondary-container)] text-white hover:bg-[var(--ink-secondary)] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <MessageSquarePlus className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Stitch Pill Search Bar */}
      <div className="px-5 pb-3">
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-[var(--ink-surface-lowest)] ring-1 ring-[var(--ink-outline-variant)]/60 focus-within:ring-2 focus-within:ring-[var(--ink-secondary-container)] transition-shadow">
          <Search className="h-4 w-4 text-[var(--ink-on-surface-variant)] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search friends or groups..."
            className="flex-1 bg-transparent text-sm text-[var(--ink-on-surface)] placeholder:text-[var(--ink-outline)] outline-none min-w-0"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="h-6 w-6 rounded-full bg-[var(--ink-surface-container)] text-[var(--ink-on-surface-variant)] hover:bg-[var(--ink-surface-high)] flex items-center justify-center cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        {/* Soft Filter Chips */}
        <div className="flex items-center gap-1.5 mt-3 overflow-x-auto">
          {(["all", "unread", "direct", "groups"] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1 rounded-full text-xs font-display font-bold capitalize transition-colors cursor-pointer shrink-0 ${
                filter === key
                  ? "bg-[var(--ink-secondary-container)] text-white"
                  : "bg-[var(--ink-surface-low)] text-[var(--ink-on-surface-variant)] hover:bg-[var(--ink-surface-container)]"
              }`}
            >
              {key}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Conversations & Offline Message Search Hits */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 pb-4 flex flex-col gap-1">
        {filteredConversations.map((conv) => (
          <ConversationRow
            key={conv.id}
            conversation={conv}
            active={selectedChatId === conv.id}
            onClick={() => {
              setHighlightedMessageId(null);
              onSelectChat(conv.id);
            }}
          />
        ))}

        {filteredConversations.length === 0 && messageHits.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center py-12 px-4 gap-2 opacity-75">
            <Users className="h-8 w-8 opacity-50" />
            <p className="font-display font-bold text-sm">
              {query ? "No matching chats or messages" : "No conversations yet"}
            </p>
            <p className="text-xs max-w-xs">
              Head to Friends or tap the QR button to add someone and start an
              encrypted conversation.
            </p>
          </div>
        ) : null}

        {messageHits.length > 0 ? (
          <div className="mt-3 pt-3 border-t border-[var(--ink-outline-variant)]">
            <div className="px-2 pb-1.5 flex items-center justify-between">
              <span className="text-xs font-bold opacity-70">
                Offline message hits
              </span>
              <InkBadge tone="primary">{messageHits.length}</InkBadge>
            </div>
            <div className="flex flex-col gap-1">
              {messageHits.map((hit) => {
                const conv = conversations.find(
                  (c) => c.id === hit.conversationId
                );
                return (
                  <button
                    key={`${hit.conversationId}:${hit.messageId}`}
                    type="button"
                    onClick={() => {
                      setHighlightedMessageId(hit.messageId);
                      onSelectChat(hit.conversationId);
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                    style={{ background: "var(--ink-surface-lowest)" }}
                  >
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="truncate">
                        {conv?.name || "Conversation"}
                      </span>
                      <span className="opacity-60 text-[10px]">
                        {hit.timestamp}
                      </span>
                    </div>
                    <p className="text-xs opacity-80 truncate mt-0.5">
                      {hit.text}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      {/* Create Group Modal */}
      <InkModal
        open={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
        title="New Encrypted Group"
        subtitle="Uses Sender Keys (HMAC-SHA256 + Ed25519 + XChaCha20-Poly1305)."
      >
        <form onSubmit={handleCreateGroup} className="flex flex-col gap-3">
          <div>
            <label className="block text-xs font-bold mb-1">Group Name</label>
            <input
              type="text"
              value={groupTitle}
              onChange={(e) => setGroupTitle(e.target.value)}
              placeholder="Design Team, Weekend Crew..."
              className="w-full rounded-xl ink-border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-secondary-container)]"
              style={{ background: "var(--ink-surface-lowest)" }}
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">
              Description (optional)
            </label>
            <input
              type="text"
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
              placeholder="What is this group about?"
              className="w-full rounded-xl ink-border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--ink-secondary-container)]"
              style={{ background: "var(--ink-surface-lowest)" }}
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1.5">
              Invite Connected Friends ({selectedMembers.length} selected)
            </label>
            <div className="max-h-52 overflow-y-auto flex flex-col gap-1.5 pr-1">
              {friendsList.length === 0 ? (
                <p className="text-xs opacity-70 py-2">
                  Add friends in the Friends tab first to invite them directly.
                </p>
              ) : (
                friendsList.map((f) => {
                  const chosen = selectedMembers.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => toggleMember(f.id)}
                      className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left cursor-pointer ${
                        chosen ? "ink-border" : "border border-[var(--ink-outline-variant)]"
                      }`}
                      style={
                        chosen
                          ? { background: "var(--grad-highlight)" }
                          : { background: "var(--ink-surface-lowest)" }
                      }
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <InkAvatar
                          name={f.name}
                          avatar={f.avatar}
                          online={f.online}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">
                            {f.name}
                          </div>
                          <div className="text-[11px] opacity-70 truncate">
                            @{f.username.replace(/^@+/, "")}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-extrabold">
                        {chosen ? "Selected" : "Add"}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {groupErr ? (
            <p className="text-xs font-bold text-[var(--ink-error)]">
              {groupErr}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <InkButton
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setGroupModalOpen(false)}
            >
              Cancel
            </InkButton>
            <InkButton
              type="submit"
              variant="primary"
              size="sm"
              loading={creatingGroup}
            >
              Create Group
            </InkButton>
          </div>
        </form>
      </InkModal>

      <QrFriendModal open={qrOpen} onClose={() => setQrOpen(false)} />
    </div>
  );
}
