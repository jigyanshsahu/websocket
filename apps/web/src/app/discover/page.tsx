"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, QrCode, Search, Users, X } from "lucide-react";
import { AppShell } from "../../components/AppShell";
import { ContactCard } from "../../components/ContactCard";
import { InkAvatar } from "../../components/InkPrimitives";
import { QrFriendModal } from "../../components/QrFriendModal";
import { apiService } from "../../services/api";
import { useAppStore } from "../../store/useAppStore";

export default function DiscoverPage() {
  const router = useRouter();
  const discoverContacts = useAppStore((s) => s.discoverContacts);
  const pendingConnections = useAppStore((s) => s.pendingConnections);
  const pendingConnectUsername = useAppStore((s) => s.pendingConnectUsername);

  const loadPendingConnections = useAppStore((s) => s.loadPendingConnections);
  const sendConnectionRequest = useAppStore((s) => s.sendConnectionRequest);
  const sendConnectionRequestByUsername = useAppStore(
    (s) => s.sendConnectionRequestByUsername
  );
  const cancelConnectionRequest = useAppStore((s) => s.cancelConnectionRequest);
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
  const [qrInitialTab, setQrInitialTab] = useState<"my-qr" | "scan">("scan");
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
  const totalRequests = incoming.length + outgoing.length;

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

  const visibleContacts = useMemo(() => {
    if (filterChip === "connected") return groupedContacts.friends;
    if (filterChip === "requests") return [];
    return [...groupedContacts.friends, ...groupedContacts.directory];
  }, [filterChip, groupedContacts]);

  return (
    <AppShell>
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 lg:px-12 py-6 lg:py-10">
        <div className="max-w-6xl mx-auto flex flex-col gap-8">
          {/* Stitch Discover Header */}
          <header className="flex flex-col gap-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-col gap-1.5">
                <span className="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full bg-[var(--ink-secondary-fixed)] text-[var(--ink-on-secondary-fixed)] font-display font-bold text-[11px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--ink-secondary-container)]" />
                  Community &amp; Friends
                </span>
                <h1 className="font-display text-3xl sm:text-[40px] leading-[1.12] font-extrabold tracking-[-0.02em] text-[var(--ink-on-surface)]">
                  Discover People.
                </h1>
              </div>
              <p className="text-sm text-[var(--ink-on-surface-variant)] max-w-sm leading-relaxed">
                Find your close friends, local creatives, and new group chats on
                KRYPT.
              </p>
            </div>

            {/* Stitch Borderless Soft Pill Search Bar + Scan QR Button */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 bg-[var(--ink-surface-low)] p-2 rounded-[28px] sm:rounded-full">
              <div className="flex-1 flex items-center gap-3 bg-[var(--ink-surface-lowest)] rounded-full px-5 py-3">
                <Search className="h-5 w-5 text-[var(--ink-primary-container)] shrink-0" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by @username, name, or bio..."
                  className="w-full bg-transparent border-0 p-0 outline-none text-sm sm:text-base text-[var(--ink-on-surface)] placeholder:text-[var(--ink-outline)]"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setQuery("")}
                    className="h-6 w-6 rounded-full bg-[var(--ink-surface-container)] flex items-center justify-center text-[var(--ink-on-surface-variant)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setQrInitialTab("my-qr");
                    setQrOpen(true);
                  }}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-[var(--ink-surface-lowest)] text-[var(--ink-on-surface-variant)] hover:bg-[var(--ink-surface-container)] font-display font-bold text-sm transition-colors cursor-pointer"
                >
                  <QrCode className="h-4 w-4" />
                  <span>My QR</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQrInitialTab("scan");
                    setQrOpen(true);
                  }}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[var(--ink-secondary-fixed)] text-[var(--ink-on-secondary-fixed)] hover:bg-[var(--ink-secondary-container)] hover:text-white font-display font-bold text-sm transition-colors cursor-pointer"
                >
                  <QrCode className="h-4 w-4" />
                  <span>Scan QR</span>
                </button>
              </div>
            </div>

            {/* Borderless Filter Chips */}
            <div
              role="tablist"
              aria-label="Filter contacts"
              className="flex flex-wrap items-center gap-2"
            >
              {(
                [
                  { id: "all", label: "All Suggested" },
                  {
                    id: "connected",
                    label: `Friends (${groupedContacts.friends.length})`,
                  },
                  { id: "requests", label: `Requests (${totalRequests})` },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  role="tab"
                  aria-selected={filterChip === chip.id}
                  onClick={() => setFilterChip(chip.id)}
                  className={`px-4 py-2 rounded-full font-display font-bold text-xs sm:text-sm transition-colors cursor-pointer ${
                    filterChip === chip.id
                      ? "bg-[var(--ink-primary-container)] text-white"
                      : "bg-[var(--ink-surface-low)] text-[var(--ink-on-surface-variant)] hover:bg-[var(--ink-surface-container)]"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </header>

          {deepLinkNotice ? (
            <div className="rounded-2xl bg-[var(--ink-primary-fixed)] text-[var(--ink-on-primary-fixed)] px-4 py-3 flex items-center justify-between gap-2 text-xs font-bold">
              <span>{deepLinkNotice}</span>
              <button
                type="button"
                onClick={() => setDeepLinkNotice(null)}
                className="cursor-pointer opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {/* Pending Requests Section */}
          {(filterChip === "requests" ||
            (filterChip === "all" && totalRequests > 0)) ? (
            <section className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">
                  Pending Requests
                </h2>
                <span className="font-display font-bold text-xs text-[var(--ink-on-surface-variant)]">
                  {totalRequests} active
                </span>
              </div>

              {totalRequests === 0 ? (
                <div className="rounded-2xl bg-[var(--ink-surface-low)] p-8 text-center text-sm text-[var(--ink-on-surface-variant)]">
                  No pending friend requests right now.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {incoming.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-xl bg-[var(--ink-surface-low)] p-5 flex flex-col gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <InkAvatar
                          name={req.peer.name}
                          avatar={req.peer.avatar}
                          online={req.peer.online}
                          size="lg"
                        />
                        <div className="min-w-0">
                          <div className="font-display font-bold text-base truncate">
                            {req.peer.name}
                          </div>
                          <div className="text-xs text-[var(--ink-on-surface-variant)] truncate">
                            @{(req.peer.username || "").replace(/^@+/, "")}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 py-1 rounded-full bg-[var(--ink-secondary-fixed)] text-[var(--ink-on-secondary-fixed)] font-display font-bold text-[11px]">
                          Incoming
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              setBusyId(req.id);
                              await respondToConnectionRequest(req.id, "accept");
                              setBusyId(null);
                            }}
                            disabled={busyId === req.id}
                            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-[var(--ink-primary-container)] text-white font-display font-bold text-xs cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Accept
                          </button>
                          <button
                            type="button"
                            aria-label="Decline"
                            onClick={async () => {
                              setBusyId(req.id);
                              await respondToConnectionRequest(req.id, "decline");
                              setBusyId(null);
                            }}
                            disabled={busyId === req.id}
                            className="h-8 w-8 rounded-full bg-[var(--ink-surface-lowest)] flex items-center justify-center cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                  {outgoing.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-xl bg-[var(--ink-surface-low)] p-5 flex flex-col gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <InkAvatar
                          name={req.peer.name}
                          avatar={req.peer.avatar}
                          online={req.peer.online}
                          size="lg"
                        />
                        <div className="min-w-0">
                          <div className="font-display font-bold text-base truncate">
                            {req.peer.name}
                          </div>
                          <div className="text-xs text-[var(--ink-on-surface-variant)] truncate">
                            @{(req.peer.username || "").replace(/^@+/, "")}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2.5 py-1 rounded-full bg-[var(--ink-tertiary-fixed)] text-[var(--ink-on-tertiary-fixed-variant)] font-display font-bold text-[11px]">
                          Outgoing
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            setBusyId(req.id);
                            await cancelConnectionRequest(req.id);
                            setBusyId(null);
                          }}
                          disabled={busyId === req.id}
                          className="px-4 py-2 rounded-full bg-[var(--ink-surface-lowest)] font-display font-bold text-xs cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : null}

          {/* Suggested / Connected Contacts 3-Column Grid */}
          {filterChip !== "requests" ? (
            <section className="flex flex-col gap-4 pb-8">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">
                  {filterChip === "connected"
                    ? "Connected Friends"
                    : "Suggested Contacts"}
                </h2>
                <span className="font-display font-bold text-xs text-[var(--ink-on-surface-variant)]">
                  {visibleContacts.length} people near your circle
                </span>
              </div>

              {visibleContacts.length === 0 ? (
                <div className="rounded-2xl bg-[var(--ink-surface-low)] p-12 flex flex-col items-center justify-center text-center gap-3">
                  <div className="w-14 h-14 rounded-full bg-[var(--ink-primary-fixed)] text-[var(--ink-primary)] flex items-center justify-center">
                    <Users className="h-6 w-6" />
                  </div>
                  <p className="font-display font-bold text-base">
                    No matching people found
                  </p>
                  <p className="text-xs text-[var(--ink-on-surface-variant)] max-w-xs">
                    Try a different name or @handle, or scan a friend&apos;s QR
                    code to connect.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {visibleContacts.map((c) => (
                    <ContactCard
                      key={c.id}
                      contact={c}
                      busy={busyId === c.id}
                      onSendRequest={async () => {
                        setBusyId(c.id);
                        await sendConnectionRequest(c.id);
                        setBusyId(null);
                      }}
                      onCancelRequest={async (reqId) => {
                        setBusyId(c.id);
                        await cancelConnectionRequest(reqId);
                        setBusyId(null);
                      }}
                      onRespond={async (reqId, action) => {
                        setBusyId(c.id);
                        await respondToConnectionRequest(reqId, action);
                        setBusyId(null);
                      }}
                      onOpenChat={() => void openContactChat(c)}
                    />
                  ))}
                </div>
              )}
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
