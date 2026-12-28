import React, { ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { MaterialIcons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { CanvasBackground } from "../../components/CanvasBackground";
import { ContactCard } from "../../components/ContactCard";
import { InkBadge } from "../../components/InkBadge";
import { InkButton } from "../../components/InkButton";
import { InkModal } from "../../components/InkModal";
import { OfflineStatusBanner } from "../../components/OfflineStatusBanner";
import { TopAppBar } from "../../components/TopAppBar";
import { FontFamilies, inkShadow, Radii, webNoOutline } from "../../constants/theme";
import { useDebounce } from "../../hooks/useDebounce";
import { useResponsiveLayout } from "../../hooks/useResponsiveLayout";
import { useAppStore, useThemeColors } from "../../store/useAppStore";
import { DiscoverContact } from "../../types";

function extractConnectHandle(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    if (trimmed.includes("://") || trimmed.includes("?connect=")) {
      const parsed = new URL(
        trimmed.startsWith("http") ? trimmed : `https://krypt.local/${trimmed.replace(/^\/+/, "")}`
      );
      const param = parsed.searchParams.get("connect");
      if (param) {
        return param.trim().replace(/^@+/, "").toLowerCase();
      }
    }
  } catch {
    // Fall back to direct handle extraction
  }
  return trimmed.replace(/^@+/, "").toLowerCase();
}

export default function DiscoverScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const { isDesktop, isWideDesktop } = useResponsiveLayout();
  const gridColumns = isWideDesktop ? 3 : isDesktop ? 2 : 1;

  const profile = useAppStore((s) => s.profile);
  const contacts = useAppStore((s) => s.discoverContacts);
  const pendingConnections = useAppStore((s) => s.pendingConnections);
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
  const loadChatData = useAppStore((s) => s.loadChatData);
  const pendingConnectUsername = useAppStore((s) => s.pendingConnectUsername);
  const setPendingConnectUsername = useAppStore(
    (s) => s.setPendingConnectUsername
  );

  useFocusEffect(
    useCallback(() => {
      void loadChatData();
    }, [loadChatData])
  );

  const [query, setQuery] = useState("");
  const [filterChip, setFilterChip] = useState<"all" | "connected" | "requests">(
    "all"
  );
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteHandle, setInviteHandle] = useState("");
  const [inviteStatus, setInviteStatus] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [inviteSending, setInviteSending] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const debouncedQuery = useDebounce(query, 120);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (!pendingConnectUsername) return;
    setQuery(pendingConnectUsername);
    setInviteHandle(pendingConnectUsername);
    setInviteStatus(null);
    setInviteOpen(true);
    setPendingConnectUsername(null);
  }, [pendingConnectUsername, setPendingConnectUsername]);

  const inviteLink = useMemo(() => {
    const origin =
      Platform.OS === "web" && typeof window !== "undefined"
        ? window.location.origin
        : "https://krypt.app";
    return `${origin}/?connect=${encodeURIComponent(profile.username)}`;
  }, [profile.username]);

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase().replace(/^@/, "");
    return contacts.filter((c) => {
      const status = c.connectionStatus ?? (c.added ? "connected" : "none");
      if (filterChip === "connected" && status !== "connected") return false;
      if (
        filterChip === "requests" &&
        status !== "incoming_pending" &&
        status !== "outgoing_pending"
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q) ||
        c.bio.toLowerCase().includes(q)
      );
    });
  }, [contacts, debouncedQuery, filterChip]);

  const handleCopyInvite = async () => {
    await Clipboard.setStringAsync(inviteLink);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  const handleSendInviteByHandle = async () => {
    const clean = extractConnectHandle(inviteHandle);
    if (clean.length < 3) {
      setInviteStatus({
        type: "error",
        text: "Enter a valid @username or invite link.",
      });
      return;
    }
    setInviteSending(true);
    setInviteStatus(null);
    const res = await sendConnectionRequestByUsername(clean);
    setInviteSending(false);
    if (!res.ok) {
      setInviteStatus({
        type: "error",
        text: res.error || "Could not send connection request.",
      });
      return;
    }
    setInviteStatus({
      type: "success",
      text:
        res.status === "connected"
          ? `Connected with @${clean}!`
          : res.status === "queued"
          ? `Offline — request to @${clean} queued (pending).`
          : `Connection request sent to @${clean}.`,
    });
    setInviteHandle("");
  };

  const handleContactAction = async (contact: DiscoverContact) => {
    setActionError(null);
    const status =
      contact.connectionStatus ?? (contact.added ? "connected" : "none");

    if (status === "none") {
      const res = await sendConnectionRequest(contact.id);
      if (!res.ok) {
        setActionError(res.error || "Could not send connection request");
      }
      return;
    }

    if (status === "outgoing_pending" && contact.pendingRequestId) {
      const res = await cancelConnectionRequest(contact.pendingRequestId);
      if (!res.ok) {
        setActionError(res.error || "Could not cancel request");
      }
      return;
    }

    if (status === "incoming_pending" && contact.pendingRequestId) {
      const res = await respondToConnectionRequest(
        contact.pendingRequestId,
        "accept"
      );
      if (!res.ok) {
        setActionError(res.error || "Could not accept request");
      } else if (res.conversationId) {
        router.push(`/chat/${res.conversationId}`);
      }
      return;
    }

    try {
      const chatId = await ensureConversationForContact(contact);
      router.push(`/chat/${chatId}`);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not open conversation"
      );
    }
  };

  const handleDeclineContact = async (contact: DiscoverContact) => {
    if (!contact.pendingRequestId) return;
    setActionError(null);
    const res = await respondToConnectionRequest(
      contact.pendingRequestId,
      "decline"
    );
    if (!res.ok) {
      setActionError(res.error || "Could not decline request");
    }
  };

  return (
    <CanvasBackground tone="surface">
      <SafeAreaView edges={["top"]} style={styles.safe}>
        {!isDesktop ? (
          <TopAppBar
            title="Discover"
            tintedIcons
            onMenuPress={() => router.push("/settings")}
            onSearchPress={() => inputRef.current?.focus()}
          />
        ) : null}

        <View style={[styles.container, isDesktop && styles.desktopContainer]}>
          <OfflineStatusBanner />
          <FlatList
            key={`discover-cols-${gridColumns}`}
            numColumns={gridColumns}
            columnWrapperStyle={
              gridColumns > 1 ? styles.gridRow : undefined
            }
            data={filtered}
            keyExtractor={(item) => item.id}
            contentContainerStyle={[
              styles.listContent,
              isDesktop && styles.desktopListContent,
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <View>
                {/* Editorial Header */}
                <View
                  style={[
                    styles.headingBlock,
                    isDesktop && styles.desktopHeadingBlock,
                  ]}
                >
                  <View style={styles.headingLeft}>
                    <InkBadge
                      label={
                        isDesktop
                          ? "Community & Friends"
                          : "Directory & Connections"
                      }
                      tone={isDesktop ? "secondaryFixed" : "tertiaryFixed"}
                    />
                    <Text
                      style={[
                        styles.title,
                        isDesktop && styles.desktopTitle,
                        { color: colors.onSurface },
                      ]}
                    >
                      {isDesktop ? "Discover People." : "Discover."}
                    </Text>
                  </View>
                  {isDesktop ? (
                    <Text
                      style={[
                        styles.desktopSubtitle,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      Find close friends, connect by @username, and jump into
                      encrypted chats on KRYPT.
                    </Text>
                  ) : null}
                </View>

                {/* Search & QR Code Scanner Row */}
                <View
                  style={[
                    styles.searchRow,
                    isDesktop && styles.desktopSearchBarWrap,
                    isDesktop && {
                      backgroundColor: colors.surfaceContainerLow,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.searchPill,
                      {
                        backgroundColor: isDesktop
                          ? colors.surfaceContainerLowest
                          : colors.surfaceContainerLow,
                      },
                    ]}
                  >
                    <MaterialIcons
                      name="alternate-email"
                      size={20}
                      color={colors.primary}
                    />
                    <TextInput
                      ref={inputRef}
                      value={query}
                      onChangeText={setQuery}
                      placeholder={
                        isDesktop
                          ? "Search by @username, name, or bio..."
                          : "Find by @username"
                      }
                      placeholderTextColor={colors.outline}
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={[styles.searchInput, { color: colors.onSurface }]}
                    />
                    {query.length > 0 ? (
                      <Pressable
                        accessibilityLabel="Clear search"
                        onPress={() => setQuery("")}
                        style={[
                          styles.clearBtn,
                          { backgroundColor: colors.surfaceContainerHigh },
                        ]}
                      >
                        <MaterialIcons
                          name="close"
                          size={15}
                          color={colors.onSurfaceVariant}
                        />
                      </Pressable>
                    ) : null}
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Invite or connect by handle"
                    onPress={() => {
                      setInviteStatus(null);
                      setInviteOpen(true);
                    }}
                    style={({ pressed }) => [
                      styles.qrBtn,
                      isDesktop && styles.desktopQrBtn,
                      { backgroundColor: colors.secondaryFixed },
                      pressed && { transform: [{ scale: 0.96 }] },
                    ]}
                  >
                    <MaterialIcons
                      name="qr-code-2"
                      size={20}
                      color={colors.onSecondaryFixed}
                    />
                    {isDesktop ? (
                      <Text
                        style={[
                          styles.desktopQrText,
                          { color: colors.onSecondaryFixed },
                        ]}
                      >
                        Invite / Handle
                      </Text>
                    ) : null}
                  </Pressable>
                </View>

                {/* Filter Chips */}
                <View style={styles.filterRow}>
                  {(
                    [
                      { key: "all", label: "All Suggested" },
                      { key: "connected", label: "Connected" },
                      {
                        key: "requests",
                        label:
                          pendingConnections.incoming.length > 0
                            ? `Requests (${pendingConnections.incoming.length})`
                            : "Requests",
                      },
                    ] as const
                  ).map((chip) => {
                    const active = filterChip === chip.key;
                    return (
                      <Pressable
                        key={chip.key}
                        accessibilityRole="button"
                        onPress={() => setFilterChip(chip.key)}
                        style={({ pressed }) => [
                          styles.filterChip,
                          {
                            backgroundColor: active
                              ? colors.primaryContainer
                              : colors.surfaceContainerLow,
                          },
                          pressed && { opacity: 0.85 },
                        ]}
                      >
                        <Text
                          style={[
                            styles.filterChipText,
                            {
                              color: active
                                ? colors.onPrimary
                                : colors.onSurfaceVariant,
                            },
                          ]}
                        >
                          {chip.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {/* Suggested Contacts Header */}
                <View style={styles.sectionHeader}>
                  <Text
                    style={[styles.sectionTitle, { color: colors.onSurface }]}
                  >
                    {pendingConnections.incoming.length > 0
                      ? `People & Requests (${pendingConnections.incoming.length} pending)`
                      : "Suggested contacts"}
                  </Text>
                  <InkBadge
                    label={`${filtered.length} ${
                      filtered.length === 1 ? "person" : "people"
                    }`}
                    tone="primaryFixed"
                  />
                </View>
              </View>
            }
            ItemSeparatorComponent={
              gridColumns > 1 ? undefined : () => <View style={{ height: 14 }} />
            }
            renderItem={({ item }) => (
              <ContactCard
                contact={item}
                gridMode={gridColumns > 1}
                style={
                  gridColumns > 1 ? { maxWidth: `${100 / gridColumns}%` } : undefined
                }
                onActionPress={() => void handleContactAction(item)}
                onDeclinePress={() => void handleDeclineContact(item)}
              />
            )}
            ListEmptyComponent={
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: colors.surfaceContainerLow },
              ]}
            >
              <Text style={[styles.emptyTitle, { color: colors.onSurface }]}>
                {debouncedQuery.trim()
                  ? "No matching people"
                  : "No other accounts yet"}
              </Text>
              <Text
                style={[styles.emptySub, { color: colors.onSurfaceVariant }]}
              >
                {debouncedQuery.trim()
                  ? "Try a different @username or invite them via link."
                  : "Share your invite link so friends can connect."}
              </Text>
            </View>
          }
        />

        {actionError ? (
          <View
            style={[
              styles.toast,
              { backgroundColor: colors.errorContainer },
            ]}
          >
            <Text style={[styles.toastText, { color: colors.onErrorContainer }]}>
              {actionError}
            </Text>
          </View>
        ) : null}
      </View>

      <InkModal
        visible={inviteOpen}
        title="Invite & Connect"
        badge="HANDLE / LINK"
        onClose={() => setInviteOpen(false)}
      >
        <View style={styles.inviteBlock}>
          <Text style={[styles.inviteLabel, { color: colors.primary }]}>
            YOUR INVITE LINK
          </Text>
          <View
            style={[
              styles.inviteLinkBox,
              { backgroundColor: colors.surfaceContainerLow },
            ]}
          >
            <Text
              style={[styles.inviteLinkText, { color: colors.onSurface }]}
              numberOfLines={1}
            >
              {inviteLink}
            </Text>
          </View>
          <InkButton
            label={
              copiedInvite
                ? "Copied invite link!"
                : `Copy link (@${profile.username})`
            }
            variant="softPurple"
            size="md"
            onPress={() => void handleCopyInvite()}
            fullWidth
          />
        </View>

        <View style={styles.inviteBlock}>
          <Text style={[styles.inviteLabel, { color: colors.secondary }]}>
            CONNECT BY @USERNAME OR LINK
          </Text>
          <TextInput
            value={inviteHandle}
            onChangeText={(val) => {
              setInviteHandle(val);
              setInviteStatus(null);
            }}
            placeholder="@username or paste invite link"
            placeholderTextColor={colors.outline}
            autoCapitalize="none"
            autoCorrect={false}
            style={[
              styles.inviteInput,
              {
                backgroundColor: colors.surfaceContainerLow,
                color: colors.onSurface,
              },
              inkShadow("sm", colors.ink),
            ]}
          />
          {inviteStatus ? (
            <Text
              style={[
                styles.inviteFeedback,
                {
                  color:
                    inviteStatus.type === "error"
                      ? colors.error
                      : colors.primary,
                },
              ]}
            >
              {inviteStatus.text}
            </Text>
          ) : null}
          <InkButton
            label={inviteSending ? "Sending..." : "Send Connection Request"}
            variant="primary"
            size="md"
            disabled={inviteSending}
            onPress={() => void handleSendInviteByHandle()}
            fullWidth
          />
        </View>
      </InkModal>
      </SafeAreaView>
    </CanvasBackground>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  container: {
    flex: 1,
    width: "100%",
    maxWidth: 448,
    alignSelf: "center",
  },
  desktopContainer: {
    maxWidth: 1120,
  },
  listContent: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 40,
  },
  desktopListContent: {
    paddingHorizontal: 36,
    paddingTop: 32,
    paddingBottom: 48,
  },
  gridRow: {
    gap: 16,
    marginBottom: 16,
  },
  headingBlock: {
    gap: 8,
    marginBottom: 20,
  },
  desktopHeadingBlock: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 24,
  },
  headingLeft: {
    alignItems: "flex-start",
    gap: 10,
  },
  desktopSubtitle: {
    fontFamily: FontFamilies.body,
    fontSize: 15,
    lineHeight: 22,
    maxWidth: 360,
    textAlign: "right",
  },
  title: {
    fontFamily: FontFamilies.display,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.64,
  },
  desktopTitle: {
    fontSize: 40,
    lineHeight: 46,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 16,
  },
  desktopSearchBarWrap: {
    padding: 8,
    borderRadius: Radii.full,
    marginBottom: 18,
  },
  searchPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: Radii.full,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontFamily: FontFamilies.body,
    fontSize: 14,
    padding: 0,
    ...webNoOutline,
  },
  clearBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  qrBtn: {
    width: 44,
    height: 44,
    borderRadius: Radii.xl,
    alignItems: "center",
    justifyContent: "center",
  },
  desktopQrBtn: {
    width: "auto",
    flexDirection: "row",
    paddingHorizontal: 18,
    borderRadius: Radii.full,
    gap: 8,
  },
  desktopQrText: {
    fontFamily: FontFamilies.heading,
    fontSize: 13,
  },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 22,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.full,
  },
  filterChipText: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  sectionTitle: {
    fontFamily: FontFamilies.heading,
    fontSize: 22,
    lineHeight: 28,
  },
  toast: {
    position: "absolute",
    bottom: 20,
    alignSelf: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radii.full,
  },
  toastText: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
  },
  emptyCard: {
    borderRadius: Radii.xl,
    padding: 24,
    alignItems: "center",
    gap: 6,
  },
  emptyTitle: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 15,
  },
  emptySub: {
    fontFamily: FontFamilies.body,
    fontSize: 13,
    textAlign: "center",
  },
  inviteBlock: {
    gap: 8,
  },
  inviteLabel: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    letterSpacing: 0.5,
  },
  inviteLinkBox: {
    borderRadius: Radii.xl,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  inviteLinkText: {
    fontFamily: FontFamilies.body,
    fontSize: 13,
  },
  inviteInput: {
    borderRadius: Radii.xl,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: FontFamilies.body,
    fontSize: 14,
    ...webNoOutline,
  },
  inviteFeedback: {
    fontFamily: FontFamilies.bodySemi,
    fontSize: 13,
  },
});
