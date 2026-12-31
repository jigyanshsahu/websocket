"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { QrCode, Search, UserCheck, UserPlus, Users, X } from "lucide-react";
import { AppShell } from "../../components/AppShell";
import { ContactCard } from "../../components/ContactCard";
import {
  InkAvatar,
  InkBadge,
  InkButton,
} from "../../components/InkPrimitives";
import { QrFriendModal } from "../../components/QrFriendModal";
import { apiService } from "../../services/api";
import { useAppStore } from "../../store/useAppStore";

export default function DiscoverPage() {
  const router = useRouter();
  const discoverContacts = useAppStore((s) => s.discoverContacts);
  const pendingConnections = useAppStore((s) => s.pendingConnections);
  const pendingConnectUsername = useAppStore(
    (s) => s.pendingConnectUsername
  );

  const loadPendingConnections = useAppStore((s) => s.loadPendingConnections);
  const sendConnectionRequest = useAppStore((s) => s.sendConnectionRequest);
  const sendConnectionRequestByUsername = useAppStore(
    (s) => s.sendConnectionRequestByUsername
  );
  const cancelConnectionRequest = useAppStore(
    (s) => s.cancelConnectionRequest
  );
  const respondToConnectionRequest = useAppStore(
    (s) => s.respondToConnectionRequest
  );
  const ensureConversationForContact = useAppStore(
    (s) => s.ensureConversationForContact
  );
  const setPendingConnectUsername = useAppStore(
    (s) => s.setPendingConnectUsername
  );
  const setActiveChatId = useAppStore((s) => s.setActiveChatId);

  const [query, setQuery] = useState("");
  const [liveResults, setLiveResults] = useState(discoverContacts);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrInitialTab, setQrInitialTab] = useState<"my-qr" | "scan">("my-qr");
  const [deepLinkNotice, setDeepLinkNotice] = useState<string | null>(null);

  useEffect(() => {
    void loadPendingConnections();
  }, [loadPendingConnections]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setLiveResults(discoverContacts);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      void apiService
        .fetchDiscoverContacts(q)
        .then((res) => {
          if (active) setLiveResults(res);
        })
        .catch(() => {
          if (active) {
            setLiveResults(
              discoverContacts.filter(
                (c) =>
                  c.name.toLowerCase().includes(q.toLowerCase()) ||
                  c.username.toLowerCase().includes(q.toLowerCase())
              )
            );
          }
        });
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, discoverContacts]);

  // Process QR deep-link ?connect=@username if arrived here
  useEffect(() => {
    if (!pendingConnectUsername) return;
    const target = pendingConnectUsername;
    setPendingConnectUsername(null);
    setDeepLinkNotice(`Connecting with @${target}...`);
    void sendConnectionRequestByUsername(target).then((res) => {
      if (res.ok) {
        setDeepLinkNotice(
          res.status === "accepted"
            ? `You and @${target} are now connected!`
            : `Friend request sent to @${target}!`
        );
      } else {
        setDeepLinkNotice(res.error || `Could not find @${target}.`);
      }
    });
  }, [
    pendingConnectUsername,
    sendConnectionRequestByUsername,
    setPendingConnectUsername,
  ]);

  const incoming = pendingConnections.incoming;
  const outgoing = pendingConnections.outgoing;

  const groupedContacts = useMemo(() => {
    const friends = liveResults.filter(
      (c) => (c.connectionStatus || "none") === "connected"
    );
    const directory = liveResults.filter(
      (c) => (c.connectionStatus || "none") !== "connected"
    );
    return { friends, directory };
  }, [liveResults]);

  const openContactChat = async (contact: (typeof liveResults)[number]) => {
    setBusyId(contact.id);
    const chatId = await ensureConversationForContact(contact);
    setBusyId(null);
    if (chatId) {
      setActiveChatId(chatId);
      router.push(
        typeof window !== "undefined" && window.innerWidth < 900
          ? `/chats/${encodeURIComponent(chatId)}`
          : "/chats"
      );
    }
  };

  return (
    <AppShell>
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="max-w-4xl mx-auto flex flex-col gap-6">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl font-extrabold">
                Friends & Directory
              </h1>
              <p className="text-xs opacity-75 mt-0.5">
                Discover users by @username or connect instantly using QR
                codes.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <InkButton
                variant="outline"
                size="sm"
                onClick={() => {
                  setQrInitialTab("my-qr");
                  setQrOpen(true);
                }}
              >
                <QrCode className="h-4 w-4" />
                My QR Code
              </InkButton>
              <InkButton
                variant="primary"
                size="sm"
                onClick={() => {
                  setQrInitialTab("scan");
                  setQrOpen(true);
                }}
              >
                <UserPlus className="h-4 w-4" />
                Scan / Add QR
              </InkButton>
            </div>
          </div>

          {deepLinkNotice ? (
            <div
              className="rounded-2xl ink-border px-4 py-3 flex items-center justify-between gap-2 text-xs font-bold"
              style={{
                background: "var(--ink-primary-fixed)",
                color: "var(--ink-on-primary-fixed)",
              }}
            >
              <span>{deepLinkNotice}</span>
              <button
                type="button"
                onClick={() => setDeepLinkNotice(null)}
                className="p-1 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {/* Search */}
          <div
            className="flex items-center gap-2.5 px-4 py-3 rounded-2xl ink-border ink-shadow-sm"
            style={{ background: "var(--ink-surface-lowest)" }}
          >
            <Search className="h-4 w-4 opacity-55 shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search people by name or @username..."
              className="flex-1 bg-transparent text-sm outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          {/* Incoming Friend Requests */}
          {incoming.length > 0 ? (
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg font-extrabold">
                  Friend Requests
                </h2>
                <InkBadge tone="secondary">{incoming.length}</InkBadge>
              </div>
              <div className="grid grid-cols-1 gap-3">
                {incoming.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-2xl ink-border ink-shadow-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    style={{ background: "var(--ink-surface-lowest)" }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <InkAvatar
                        name={req.peer.name}
                        avatar={req.peer.avatar}
                        online={req.peer.online}
                        size="lg"
                      />
                      <div className="min-w-0">
                        <div className="font-display font-extrabold text-base truncate">
                          {req.peer.name}
                        </div>
                        <div className="text-xs font-bold text-[var(--ink-primary)]">
                          @{req.peer.username}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <InkButton
                        variant="primary"
                        size="sm"
                        loading={busyId === req.id}
                        onClick={async () => {
                          setBusyId(req.id);
                          const res = await respondToConnectionRequest(
                            req.id,
                            "accept"
                          );
                          setBusyId(null);
                          if (res.ok && res.conversationId) {
                            setActiveChatId(res.conversationId);
                          }
                        }}
                      >
                        Accept
                      </InkButton>
                      <InkButton
                        variant="outline"
                        size="sm"
                        loading={busyId === req.id}
                        onClick={async () => {
                          setBusyId(req.id);
                          await respondToConnectionRequest(req.id, "decline");
                          setBusyId(null);
                        }}
                      >
                        Decline
                      </InkButton>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Outgoing Pending */}
          {outgoing.length > 0 ? (
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg font-extrabold">
                  Sent Requests
                </h2>
                <InkBadge tone="warning">{outgoing.length}</InkBadge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {outgoing.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-2xl ink-border p-3.5 flex items-center justify-between gap-2"
                    style={{ background: "var(--ink-surface-lowest)" }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <InkAvatar
                        name={req.peer.name}
                        avatar={req.peer.avatar}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-sm truncate">
                          {req.peer.name}
                        </div>
                        <div className="text-xs opacity-70 truncate">
                          @{req.peer.username}
                        </div>
                      </div>
                    </div>
                    <InkButton
                      size="sm"
                      variant="outline"
                      loading={busyId === req.id}
                      onClick={async () => {
                        setBusyId(req.id);
                        await cancelConnectionRequest(req.id);
                        setBusyId(null);
                      }}
                    >
                      Cancel
                    </InkButton>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Connected Friends */}
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-[var(--ink-primary)]" />
              <h2 className="font-display text-lg font-extrabold">
                Connected Friends ({groupedContacts.friends.length})
              </h2>
            </div>

            {groupedContacts.friends.length === 0 ? (
              <div
                className="rounded-2xl ink-border p-6 text-center text-xs opacity-75"
                style={{ background: "var(--ink-surface-lowest)" }}
              >
                No connected friends yet. Scan someone&apos;s QR code or send a
                request below!
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {groupedContacts.friends.map((contact) => (
                  <ContactCard
                    key={contact.id}
                    contact={contact}
                    busy={busyId === contact.id}
                    onSendRequest={() => {}}
                    onCancelRequest={(id) => void cancelConnectionRequest(id)}
                    onRespond={(id, act) =>
                      void respondToConnectionRequest(id, act)
                    }
                    onOpenChat={() => void openContactChat(contact)}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Discoverable Directory */}
          <section className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-[var(--ink-secondary)]" />
              <h2 className="font-display text-lg font-extrabold">
                Discover People ({groupedContacts.directory.length})
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {groupedContacts.directory.map((contact) => (
                <ContactCard
                  key={contact.id}
                  contact={contact}
                  busy={busyId === contact.id}
                  onSendRequest={async () => {
                    setBusyId(contact.id);
                    await sendConnectionRequest(contact.id);
                    setBusyId(null);
                  }}
                  onCancelRequest={async (reqId) => {
                    setBusyId(contact.id);
                    await cancelConnectionRequest(reqId);
                    setBusyId(null);
                  }}
                  onRespond={async (reqId, act) => {
                    setBusyId(contact.id);
                    await respondToConnectionRequest(reqId, act);
                    setBusyId(null);
                  }}
                  onOpenChat={() => void openContactChat(contact)}
                />
              ))}
            </div>
          </section>
        </div>
      </div>

      <QrFriendModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        initialTab={qrInitialTab}
      />
    </AppShell>
  );
}
