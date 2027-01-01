"use client";

import { useEffect, useMemo, useState } from "react";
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
  const [filterChip, setFilterChip] = useState<"all" | "connected" | "requests">(
    "all"
  );
  const [liveResults, setLiveResults] = useState(discoverContacts);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrInitialTab, setQrInitialTab] = useState<"my-qr" | "scan">("my-qr");
  const [deepLinkNotice, setDeepLinkNotice] = useState<string | null>(null);

  useEffect(() => {
    void loadPendingConnections();
  }, [loadPendingConnections]);

  useEffect(() => {
    const q = query.trim().replace(/^@/, "");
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
                  c.username.toLowerCase().includes(q.toLowerCase()) ||
                  (c.bio || "").toLowerCase().includes(q.toLowerCase())
              )
            );
          }
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, discoverContacts]);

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

  const showFriends = filterChip === "all" || filterChip === "connected";
  const showDirectory = filterChip === "all";
  const showRequests = filterChip === "all" || filterChip === "requests";

  return (
    <AppShell>
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="max-w-6xl mx-auto flex flex-col gap-6">
          {/* Stitch Editorial Desktop Header */}
          <div className="flex flex-col min-[900px]:flex-row min-[900px]:items-end justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <div>
                <InkBadge tone="secondary" inked className="-rotate-1">
                  Community &amp; Friends
                </InkBadge>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight">
                Discover People.
              </h1>
            </div>
            <p className="text-xs sm:text-sm opacity-75 max-w-md min-[900px]:text-right">
              Find close friends, connect by @username or scannable QR code, and
              jump into encrypted chats on KRYPT.
            </p>
          </div>

          {deepLinkNotice ? (
            <div
              className="rounded-2xl ink-border ink-shadow-sm px-4 py-3 flex items-center justify-between gap-2 text-xs font-bold"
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

          {/* Stitch Frosted Search & Filter Bar */}
          <div className="rounded-3xl ink-border ink-shadow-md ink-glass p-3 sm:p-4 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div
                className="flex-1 flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl ink-border"
                style={{ background: "var(--ink-surface-lowest)" }}
              >
                <Search className="h-4 w-4 text-[var(--ink-primary)] shrink-0" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by @username, name, or bio..."
                  className="flex-1 bg-transparent text-sm outline-none min-w-0"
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

              <div className="flex items-center gap-2 shrink-0">
                <InkButton
                  variant="outline"
                  size="md"
                  onClick={() => {
                    setQrInitialTab("my-qr");
                    setQrOpen(true);
                  }}
                >
                  <QrCode className="h-4 w-4" />
                  My QR
                </InkButton>
                <InkButton
                  variant="primary"
                  size="md"
                  onClick={() => {
                    setQrInitialTab("scan");
                    setQrOpen(true);
                  }}
                >
                  <UserPlus className="h-4 w-4" />
                  Scan QR
                </InkButton>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {(
                [
                  { id: "all", label: "All People" },
                  {
                    id: "connected",
                    label: `Friends (${groupedContacts.friends.length})`,
                  },
                  {
                    id: "requests",
                    label: `Requests (${incoming.length + outgoing.length})`,
                  },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilterChip(chip.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all cursor-pointer ${
                    filterChip === chip.id
                      ? "ink-border ink-shadow-sm text-white"
                      : "border border-[var(--ink-outline-variant)] opacity-80 hover:opacity-100"
                  }`}
                  style={
                    filterChip === chip.id
                      ? { background: "var(--grad-primary)" }
                      : { background: "var(--ink-surface-lowest)" }
                  }
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {/* Incoming Friend Requests */}
          {showRequests && incoming.length > 0 ? (
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg font-extrabold">
                  Friend Requests
                </h2>
                <InkBadge tone="secondary" inked>
                  {incoming.length}
                </InkBadge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {incoming.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-2xl ink-border ink-shadow-sm ink-glass p-4 flex flex-col justify-between gap-3"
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
                        <div className="text-xs font-bold text-[var(--ink-primary)] truncate">
                          @{req.peer.username.replace(/^@+/, "")}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <InkButton
                        variant="primary"
                        size="sm"
                        className="flex-1"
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
          {showRequests && outgoing.length > 0 ? (
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg font-extrabold">
                  Sent Requests
                </h2>
                <InkBadge tone="warning" inked>
                  {outgoing.length}
                </InkBadge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {outgoing.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-2xl ink-border ink-shadow-sm ink-glass p-3.5 flex items-center justify-between gap-2"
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
                          @{req.peer.username.replace(/^@+/, "")}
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
          {showFriends ? (
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <UserCheck className="h-5 w-5 text-[var(--ink-primary)]" />
                <h2 className="font-display text-lg font-extrabold">
                  Connected Friends ({groupedContacts.friends.length})
                </h2>
              </div>

              {groupedContacts.friends.length === 0 ? (
                <div className="rounded-2xl ink-border ink-glass p-6 text-center text-xs opacity-75">
                  No connected friends yet. Scan someone&apos;s QR code or send a
                  request below!
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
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
          ) : null}

          {/* Discoverable Directory */}
          {showDirectory ? (
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-[var(--ink-secondary)]" />
                <h2 className="font-display text-lg font-extrabold">
                  Discover People ({groupedContacts.directory.length})
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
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
          ) : null}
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
