import React, { ComponentRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { FontFamilies, InkGradients, Radii, webBlur, webGradient, webNoOutline } from "../constants/theme";
import { useDebounce } from "../hooks/useDebounce";
import { useAppStore, useThemeColors } from "../store/useAppStore";
import { OfflineMessageSearchHit } from "../types";
import { Avatar } from "./Avatar";
import { ConversationRow } from "./ConversationRow";
import { InkButton } from "./InkButton";
import { InkModal } from "./InkModal";
import { OfflineStatusBanner } from "./OfflineStatusBanner";

function buildDynamicKicker(): string {
  const now = new Date();
  const hour = now.getHours();
  const greeting =
    hour < 12 ? "GOOD MORNING" : hour < 18 ? "GOOD AFTERNOON" : "GOOD EVENING";
  const dateLabel = now
    .toLocaleDateString("en-US", { month: "short", day: "numeric" })
    .toUpperCase();
  return `${greeting} — ${dateLabel}`;
}

export interface ConversationsListPaneHandle {
  focusSearch: () => void;
}

interface ConversationsListPaneProps {
  desktopColumn?: boolean;
  selectedChatId?: string | null;
  onSelectChat: (chatId: string) => void;
}

export const ConversationsListPane = React.forwardRef<
  ConversationsListPaneHandle,
  ConversationsListPaneProps
>(function ConversationsListPane(
  { desktopColumn = false, selectedChatId = null, onSelectChat },
  ref
) {
  const router = useRouter();
  const colors = useThemeColors();
  const appearance = useAppStore((s) => s.settings.appearance);
  const grads = appearance === "dark" ? InkGradients.dark : InkGradients.light;
  const conversations = useAppStore((s) => s.conversations);
  const discoverContacts = useAppStore((s) => s.discoverContacts);
  const isOnline = useAppStore((s) => s.isOnline);
  const wsConnected = useAppStore((s) => s.wsConnected);
  const ensureConversationForContact = useAppStore(
    (s) => s.ensureConversationForContact
  );
  const createGroup = useAppStore((s) => s.createGroup);
  const markChatRead = useAppStore((s) => s.markChatRead);
  const searchOfflineMessages = useAppStore((s) => s.searchOfflineMessages);
  const setHighlightedMessageId = useAppStore((s) => s.setHighlightedMessageId);

  const [query, setQuery] = useState("");
  const [messageHits, setMessageHits] = useState<OfflineMessageSearchHit[]>([]);
  const [searchFocused, setSearchFocused] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeMode, setComposeMode] = useState<"direct" | "group">("direct");
  const [groupTitle, setGroupTitle] = useState("");
  const [groupDescription, setGroupDescription] = useState("");
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [composeError, setComposeError] = useState<string | null>(null);
  const debouncedQuery = useDebounce(query, 120);
  const searchRef = useRef<ComponentRef<typeof TextInput>>(null);
  const kickerLabel = useMemo(() => buildDynamicKicker(), []);

  useImperativeHandle(ref, () => ({
    focusSearch: () => searchRef.current?.focus(),
  }));

  const trimmed = debouncedQuery.trim().toLowerCase();
  const isSearching = trimmed.length > 0;

  useEffect(() => {
    if (!trimmed) {
      setMessageHits([]);
      return;
    }
    let cancelled = false;
    void searchOfflineMessages(trimmed, { limit: 25 }).then((hits) => {
      if (!cancelled) setMessageHits(hits);
    });
    return () => {
      cancelled = true;
    };
  }, [trimmed, searchOfflineMessages]);

  const filtered = useMemo(() => {
    if (!trimmed) return conversations;
    return conversations.filter(
      (c) =>
        c.name.toLowerCase().includes(trimmed) ||
        c.username.toLowerCase().includes(trimmed) ||
        c.lastMessage.toLowerCase().includes(trimmed)
    );
  }, [conversations, trimmed]);

  const handleOpenChat = (chatId: string) => {
    markChatRead(chatId);
    onSelectChat(chatId);
  };

  return (
    <View
      style={[
        styles.container,
        desktopColumn && [
          styles.desktopColumn,
          {
            backgroundColor: colors.surface + "C4",
            borderRightColor: colors.outlineVariant + "35",
          },
          webBlur(14),
        ],
      ]}
    >
      <OfflineStatusBanner />

      {desktopColumn ? (
        <View style={styles.desktopHeader}>
          <View style={styles.desktopTitleRow}>
            <Text style={[styles.desktopTitle, { color: colors.onSurface }]}>
              Conversations.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="New message"
              onPress={() => setComposeOpen(true)}
              style={({ pressed }) => [
                styles.desktopComposeBtn,
                { backgroundColor: colors.secondaryContainer },
                webGradient(grads.secondaryAction),
                pressed && { transform: [{ scale: 0.94 }] },
              ]}
            >
              <MaterialIcons
                name="edit"
                size={18}
                color={colors.onSecondaryContainer}
              />
            </Pressable>
          </View>

          <View
            style={[
              styles.searchPill,
              styles.desktopSearchPill,
              {
                backgroundColor: colors.surfaceContainerLowest,
                borderColor:
                  searchFocused || isSearching
                    ? colors.secondaryContainer
                    : colors.outlineVariant + "40",
                borderWidth: searchFocused || isSearching ? 2 : 1,
              },
            ]}
          >
            <MaterialIcons
              name="search"
              size={20}
              color={searchFocused || isSearching ? colors.secondary : colors.onSurfaceVariant}
            />
            <TextInput
              ref={searchRef}
              value={query}
              onChangeText={setQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              placeholder="Search friends or groups..."
              placeholderTextColor={colors.outline}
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

          {isSearching ? (
            <Text
              style={[
                styles.resultsLabel,
                styles.desktopResultsLabel,
                { color: colors.onSurfaceVariant },
              ]}
            >
              SEARCH RESULTS ({filtered.length})
            </Text>
          ) : null}
        </View>
      ) : null}

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          desktopColumn && styles.desktopListContent,
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          desktopColumn ? undefined : (
            <View>
              {/* Editorial Greeting & Heading */}
              <View style={styles.heroHeading}>
                <View style={styles.kickerRow}>
                  <Text style={[styles.kicker, { color: colors.secondary }]}>
                    {kickerLabel}
                  </Text>
                  {!isOnline ? (
                    <Text
                      style={[
                        styles.syncLabel,
                        { color: colors.tertiary },
                      ]}
                    >
                      Offline
                    </Text>
                  ) : !wsConnected ? (
                    <Text
                      style={[
                        styles.syncLabel,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      Reconnecting…
                    </Text>
                  ) : null}
                </View>
                <Text style={[styles.pageTitle, { color: colors.onSurface }]}>
                  Conversations.
                </Text>
              </View>

              {/* Search Field */}
              <View
                style={[
                  styles.searchPill,
                  {
                    backgroundColor: colors.surfaceContainerLowest,
                    borderColor:
                      searchFocused || isSearching
                        ? colors.primary
                        : "transparent",
                    borderWidth: searchFocused || isSearching ? 2 : 0,
                  },
                ]}
              >
                <MaterialIcons
                  name="search"
                  size={20}
                  color={colors.primary}
                />
                <TextInput
                  ref={searchRef}
                  value={query}
                  onChangeText={setQuery}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setSearchFocused(false)}
                  placeholder="Search @username or messages..."
                  placeholderTextColor={colors.outline}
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
                      size={16}
                      color={colors.onSurfaceVariant}
                    />
                  </Pressable>
                ) : null}
              </View>

              {isSearching ? (
                <Text
                  style={[
                    styles.resultsLabel,
                    { color: colors.onSurfaceVariant },
                  ]}
                >
                  SEARCH RESULTS ({filtered.length})
                </Text>
              ) : null}
            </View>
          )
        }
        ItemSeparatorComponent={() => (
          <View style={{ height: desktopColumn ? 8 : 12 }} />
        )}
        renderItem={({ item, index }) => (
          <ConversationRow
            conversation={item}
            highlighted={
              selectedChatId === item.id ||
              (!selectedChatId && !isSearching && index === 0 && item.unread)
            }
            onPress={() => handleOpenChat(item.id)}
          />
        )}
        ListEmptyComponent={
          isSearching && messageHits.length > 0 ? undefined : (
            <View
              style={[
                styles.emptyCard,
                {
                  backgroundColor: desktopColumn
                    ? "transparent"
                    : colors.surfaceContainerLow,
                },
              ]}
            >
              <View
                style={[
                  styles.emptyIconCircle,
                  { backgroundColor: colors.primaryFixed },
                ]}
              >
                <MaterialIcons
                  name={isSearching ? "search-off" : "chat-bubble-outline"}
                  size={26}
                  color={colors.primary}
                />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.onSurface }]}>
                {isSearching ? "No conversations found" : "No conversations yet"}
              </Text>
              <Text
                style={[styles.emptySub, { color: colors.onSurfaceVariant }]}
              >
                {isSearching
                  ? "Try searching for a different name, keyword, or message."
                  : "Start a chat or visit Discover to connect with friends."}
              </Text>
              {isSearching ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setQuery("")}
                  style={({ pressed }) => [
                    styles.clearSearchBtn,
                    { backgroundColor: colors.primaryFixed },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Text
                    style={[styles.clearSearchBtnText, { color: colors.primary }]}
                  >
                    Clear Search
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )
        }
        ListFooterComponent={
          isSearching && messageHits.length > 0 ? (
            <View style={styles.msgSearchSection}>
              <Text
                style={[
                  styles.resultsLabel,
                  { color: colors.secondary, marginTop: 14, marginBottom: 8 },
                ]}
              >
                MESSAGE MATCHES ({messageHits.length})
              </Text>
              {messageHits.map((hit) => (
                <Pressable
                  key={`${hit.conversationId}-${hit.messageId}`}
                  onPress={() => {
                    setHighlightedMessageId(hit.messageId);
                    handleOpenChat(hit.conversationId);
                  }}
                  style={({ pressed }) => [
                    styles.msgHitCard,
                    { backgroundColor: colors.surfaceContainerLow },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <View style={styles.msgHitTop}>
                    <Text
                      style={[styles.msgHitChat, { color: colors.onSurface }]}
                      numberOfLines={1}
                    >
                      {hit.conversationName}
                    </Text>
                    <Text
                      style={[
                        styles.msgHitTime,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      {hit.timestamp}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.msgHitSnippet,
                      { color: colors.onSurfaceVariant },
                    ]}
                    numberOfLines={2}
                  >
                    {hit.isOwn
                      ? "You: "
                      : hit.isGroup && hit.senderName
                      ? `${hit.senderName}: `
                      : ""}
                    {hit.text}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : undefined
        }
      />

      {!desktopColumn ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New conversation"
          onPress={() => setComposeOpen(true)}
          style={({ pressed }) => [
            styles.fab,
            { backgroundColor: colors.secondaryContainer },
            webGradient(grads.secondaryAction),
            pressed && { transform: [{ scale: 0.94 }] },
          ]}
        >
          <MaterialIcons
            name="edit"
            size={24}
            color={colors.onSecondaryContainer}
          />
        </Pressable>
      ) : null}

      <InkModal
        visible={composeOpen}
        title={composeMode === "group" ? "New Group Chat" : "New Conversation"}
        badge={composeMode === "group" ? "SENDER KEYS E2EE" : "1-TO-1 CHAT"}
        onClose={() => {
          setComposeError(null);
          setComposeOpen(false);
        }}
      >
        <View style={styles.composeTabs}>
          <Pressable
            onPress={() => {
              setComposeMode("direct");
              setComposeError(null);
            }}
            style={[
              styles.composeTabBtn,
              {
                backgroundColor:
                  composeMode === "direct"
                    ? colors.secondaryFixed
                    : colors.surfaceContainerLow,
              },
            ]}
          >
            <MaterialIcons
              name="person"
              size={15}
              color={
                composeMode === "direct"
                  ? colors.secondary
                  : colors.onSurfaceVariant
              }
            />
            <Text
              style={[
                styles.composeTabText,
                {
                  color:
                    composeMode === "direct"
                      ? colors.secondary
                      : colors.onSurfaceVariant,
                },
              ]}
            >
              1-to-1 Chat
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setComposeMode("group");
              setComposeError(null);
            }}
            style={[
              styles.composeTabBtn,
              {
                backgroundColor:
                  composeMode === "group"
                    ? colors.secondaryFixed
                    : colors.surfaceContainerLow,
              },
            ]}
          >
            <MaterialIcons
              name="groups"
              size={15}
              color={
                composeMode === "group"
                  ? colors.secondary
                  : colors.onSurfaceVariant
              }
            />
            <Text
              style={[
                styles.composeTabText,
                {
                  color:
                    composeMode === "group"
                      ? colors.secondary
                      : colors.onSurfaceVariant,
                },
              ]}
            >
              New Group
            </Text>
          </Pressable>
        </View>

        {composeError ? (
          <Text style={[styles.composeError, { color: colors.error }]}>
            {composeError}
          </Text>
        ) : null}

        {composeMode === "group" ? (
          <View style={styles.groupCreateWrap}>
            <TextInput
              value={groupTitle}
              onChangeText={(val) => {
                setGroupTitle(val);
                setComposeError(null);
              }}
              placeholder="Group name (e.g. Weekend Crew)"
              placeholderTextColor={colors.outline}
              style={[
                styles.groupInput,
                {
                  backgroundColor: colors.surfaceContainerLow,
                  color: colors.onSurface,
                },
              ]}
            />
            <TextInput
              value={groupDescription}
              onChangeText={setGroupDescription}
              placeholder="Optional topic or description"
              placeholderTextColor={colors.outline}
              style={[
                styles.groupInput,
                {
                  backgroundColor: colors.surfaceContainerLow,
                  color: colors.onSurface,
                },
              ]}
            />
            <Text
              style={[
                styles.resultsLabel,
                { color: colors.onSurfaceVariant, marginBottom: 2 },
              ]}
            >
              SELECT CONNECTED MEMBERS ({selectedMemberIds.length})
            </Text>
            <View style={styles.composeList}>
              {discoverContacts.filter((c) => c.added).length === 0 ? (
                <Text
                  style={[
                    styles.emptySub,
                    {
                      color: colors.onSurfaceVariant,
                      textAlign: "center",
                      paddingVertical: 8,
                    },
                  ]}
                >
                  Connect with at least 1 friend in Discover first.
                </Text>
              ) : (
                discoverContacts
                  .filter((c) => c.added)
                  .map((contact) => {
                    const selected = selectedMemberIds.includes(contact.id);
                    return (
                      <Pressable
                        key={contact.id}
                        onPress={() => {
                          setSelectedMemberIds((prev) =>
                            prev.includes(contact.id)
                              ? prev.filter((id) => id !== contact.id)
                              : [...prev, contact.id]
                          );
                        }}
                        style={({ pressed }) => [
                          styles.composeItem,
                          {
                            backgroundColor: selected
                              ? colors.primaryFixed
                              : colors.surfaceContainerLow,
                          },
                          pressed && { opacity: 0.85 },
                        ]}
                      >
                        <Avatar
                          uri={contact.avatar}
                          name={contact.name}
                          size={36}
                        />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text
                            style={[
                              styles.composeName,
                              { color: colors.onSurface },
                            ]}
                            numberOfLines={1}
                          >
                            {contact.name}
                          </Text>
                          <Text
                            style={[
                              styles.composeHandle,
                              { color: colors.secondary },
                            ]}
                            numberOfLines={1}
                          >
                            {contact.username}
                          </Text>
                        </View>
                        <MaterialIcons
                          name={
                            selected ? "check-circle" : "radio-button-unchecked"
                          }
                          size={20}
                          color={selected ? colors.primary : colors.outline}
                        />
                      </Pressable>
                    );
                  })
              )}
            </View>
            <InkButton
              label={
                creatingGroup ? "Creating Group..." : "Create Encrypted Group"
              }
              variant="primary"
              size="md"
              disabled={creatingGroup}
              onPress={async () => {
                if (groupTitle.trim().length < 2) {
                  setComposeError("Enter a group name (2+ characters)");
                  return;
                }
                if (selectedMemberIds.length === 0) {
                  setComposeError("Select at least 1 connected contact");
                  return;
                }
                setCreatingGroup(true);
                const res = await createGroup({
                  title: groupTitle.trim(),
                  description: groupDescription.trim(),
                  memberIds: selectedMemberIds,
                });
                setCreatingGroup(false);
                if (!res.ok || !res.conversationId) {
                  setComposeError(res.error || "Failed to create group");
                  return;
                }
                setGroupTitle("");
                setGroupDescription("");
                setSelectedMemberIds([]);
                setComposeOpen(false);
                onSelectChat(res.conversationId);
              }}
              fullWidth
            />
          </View>
        ) : (
          <View style={styles.composeList}>
            {discoverContacts.filter((c) => c.added).length === 0 ? (
              <Text
                style={[
                  styles.emptySub,
                  {
                    color: colors.onSurfaceVariant,
                    textAlign: "center",
                    paddingVertical: 8,
                  },
                ]}
              >
                No connected contacts yet. Send or accept a connection request in
                Discover.
              </Text>
            ) : (
              discoverContacts
                .filter((c) => c.added)
                .map((contact) => (
                  <Pressable
                    key={contact.id}
                    onPress={async () => {
                      setComposeError(null);
                      try {
                        const chatId = await ensureConversationForContact(
                          contact
                        );
                        setComposeOpen(false);
                        onSelectChat(chatId);
                      } catch (err) {
                        setComposeError(
                          err instanceof Error
                            ? err.message
                            : "Could not start conversation"
                        );
                      }
                    }}
                    style={({ pressed }) => [
                      styles.composeItem,
                      { backgroundColor: colors.surfaceContainerLow },
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <Avatar uri={contact.avatar} name={contact.name} size={40} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        style={[styles.composeName, { color: colors.onSurface }]}
                        numberOfLines={1}
                      >
                        {contact.name}
                      </Text>
                      <Text
                        style={[
                          styles.composeHandle,
                          { color: colors.secondary },
                        ]}
                        numberOfLines={1}
                      >
                        {contact.username}
                      </Text>
                    </View>
                    <MaterialIcons
                      name="arrow-forward"
                      size={18}
                      color={colors.primary}
                    />
                  </Pressable>
                ))
            )}
          </View>
        )}

        <InkButton
          label="Browse Discover →"
          variant="softPurple"
          size="md"
          onPress={() => {
            setComposeOpen(false);
            router.push("/(tabs)/discover");
          }}
          fullWidth
        />
      </InkModal>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: "100%",
    maxWidth: 448,
    alignSelf: "center",
  },
  desktopColumn: {
    width: 360,
    maxWidth: 360,
    flexGrow: 0,
    flexShrink: 0,
    alignSelf: "stretch",
    borderRightWidth: 1,
  },
  desktopHeader: {
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 12,
  },
  desktopTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  desktopTitle: {
    fontFamily: FontFamilies.display,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.5,
  },
  desktopComposeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  desktopSearchPill: {
    marginBottom: 8,
  },
  desktopResultsLabel: {
    marginTop: 8,
    marginBottom: 0,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 100,
  },
  desktopListContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 24,
    flexGrow: 1,
  },
  heroHeading: {
    marginBottom: 20,
    gap: 6,
  },
  kickerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  syncLabel: {
    fontFamily: FontFamilies.bodySemi,
    fontSize: 11,
    lineHeight: 14,
  },
  composeError: {
    fontFamily: FontFamilies.bodySemi,
    fontSize: 13,
  },
  kicker: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  pageTitle: {
    fontFamily: FontFamilies.display,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.64,
  },
  searchPill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: Radii.full,
    paddingLeft: 16,
    paddingRight: 10,
    paddingVertical: 10,
    gap: 10,
    marginBottom: 24,
  },
  searchInput: {
    flex: 1,
    fontFamily: FontFamilies.body,
    fontSize: 14,
    padding: 0,
    ...webNoOutline,
  },
  clearBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  resultsLabel: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.6,
    marginBottom: 12,
  },
  emptyCard: {
    borderRadius: Radii.xl,
    padding: 28,
    alignItems: "center",
    gap: 8,
    marginTop: 20,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 16,
    textAlign: "center",
  },
  emptySub: {
    fontFamily: FontFamilies.body,
    fontSize: 13,
    textAlign: "center",
    maxWidth: 250,
  },
  clearSearchBtn: {
    marginTop: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: Radii.full,
  },
  clearSearchBtnText: {
    fontFamily: FontFamilies.heading,
    fontSize: 13,
  },
  fab: {
    position: "absolute",
    right: 22,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
  },
  composeList: {
    gap: 8,
  },
  composeItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: Radii.xl,
  },
  composeName: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 14,
  },
  composeHandle: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
  },
  composeTabs: {
    flexDirection: "row",
    gap: 8,
  },
  composeTabBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: Radii.full,
  },
  composeTabText: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
  },
  groupCreateWrap: {
    gap: 10,
  },
  groupInput: {
    borderRadius: Radii.xl,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: FontFamilies.body,
    fontSize: 14,
    ...webNoOutline,
  },
  msgSearchSection: {
    gap: 8,
    paddingBottom: 16,
  },
  msgHitCard: {
    borderRadius: Radii.xl,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 4,
  },
  msgHitTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  msgHitChat: {
    flex: 1,
    fontFamily: FontFamilies.bodyBold,
    fontSize: 13,
  },
  msgHitTime: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
  },
  msgHitSnippet: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    lineHeight: 17,
  },
});
