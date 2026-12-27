import React, { ComponentRef, useCallback, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar } from "../../components/Avatar";
import { ConversationRow } from "../../components/ConversationRow";
import { InkButton } from "../../components/InkButton";
import { InkModal } from "../../components/InkModal";
import { TopAppBar } from "../../components/TopAppBar";
import { FontFamilies, Radii, webNoOutline } from "../../constants/theme";
import { useDebounce } from "../../hooks/useDebounce";
import { useAppStore, useThemeColors } from "../../store/useAppStore";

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

export default function ConversationsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const conversations = useAppStore((s) => s.conversations);
  const discoverContacts = useAppStore((s) => s.discoverContacts);
  const wsConnected = useAppStore((s) => s.wsConnected);
  const ensureConversationForContact = useAppStore(
    (s) => s.ensureConversationForContact
  );
  const markChatRead = useAppStore((s) => s.markChatRead);
  const loadChatData = useAppStore((s) => s.loadChatData);

  useFocusEffect(
    useCallback(() => {
      void loadChatData();
    }, [loadChatData])
  );

  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeError, setComposeError] = useState<string | null>(null);
  const debouncedQuery = useDebounce(query, 120);
  const searchRef = useRef<ComponentRef<typeof TextInput>>(null);
  const kickerLabel = useMemo(() => buildDynamicKicker(), []);

  const trimmed = debouncedQuery.trim().toLowerCase();
  const isSearching = trimmed.length > 0;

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
    router.push(`/chat/${chatId}`);
  };

  return (
    <SafeAreaView
      edges={["top"]}
      style={[styles.safe, { backgroundColor: colors.background }]}
    >
      <TopAppBar
        title="Conversations"
        onMenuPress={() => router.push("/settings")}
        onSearchPress={() => searchRef.current?.focus()}
      />

      <View style={styles.container}>
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <View>
              {/* Editorial Greeting & Heading */}
              <View style={styles.heroHeading}>
                <View style={styles.kickerRow}>
                  <Text style={[styles.kicker, { color: colors.secondary }]}>
                    {kickerLabel}
                  </Text>
                  {!wsConnected ? (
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
          }
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          renderItem={({ item, index }) => (
            <ConversationRow
              conversation={item}
              highlighted={!isSearching && index === 0 && item.unread}
              onPress={() => handleOpenChat(item.id)}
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
                {isSearching ? "No matches found" : "No conversations yet"}
              </Text>
              <Text
                style={[styles.emptySub, { color: colors.onSurfaceVariant }]}
              >
                {isSearching
                  ? "Try another name, @username, or keyword."
                  : "Tap + or visit Discover to start chatting."}
              </Text>
            </View>
          }
        />

        {/* Floating Compose Action Button */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New conversation"
          onPress={() => setComposeOpen(true)}
          style={({ pressed }) => [
            styles.fab,
            { backgroundColor: colors.secondaryContainer },
            pressed && { transform: [{ scale: 0.94 }] },
          ]}
        >
          <MaterialIcons
            name="edit"
            size={24}
            color={colors.onSecondaryContainer}
          />
        </Pressable>
      </View>

      <InkModal
        visible={composeOpen}
        title="New Conversation"
        badge="1-TO-1 CHAT"
        onClose={() => {
          setComposeError(null);
          setComposeOpen(false);
        }}
      >
        {composeError ? (
          <Text style={[styles.composeError, { color: colors.error }]}>
            {composeError}
          </Text>
        ) : null}
        <View style={styles.composeList}>
          {discoverContacts.filter((c) => c.added).length === 0 ? (
            <Text
              style={[
                styles.emptySub,
                { color: colors.onSurfaceVariant, textAlign: "center", paddingVertical: 8 },
              ]}
            >
              No connected contacts yet. Send or accept a connection request in Discover.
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
                      const chatId = await ensureConversationForContact(contact);
                      setComposeOpen(false);
                      router.push(`/chat/${chatId}`);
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
                      style={[styles.composeHandle, { color: colors.secondary }]}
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
    </SafeAreaView>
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
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 100,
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
    padding: 24,
    alignItems: "center",
    gap: 4,
  },
  emptyTitle: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 15,
  },
  emptySub: {
    fontFamily: FontFamilies.body,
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
});
