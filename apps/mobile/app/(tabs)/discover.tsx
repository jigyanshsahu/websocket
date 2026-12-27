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
import { ContactCard } from "../../components/ContactCard";
import { InkBadge } from "../../components/InkBadge";
import { TopAppBar } from "../../components/TopAppBar";
import { FontFamilies, Radii } from "../../constants/theme";
import { useDebounce } from "../../hooks/useDebounce";
import { useAppStore, useThemeColors } from "../../store/useAppStore";
import { DiscoverContact } from "../../types";

export default function DiscoverScreen() {
  const router = useRouter();
  const colors = useThemeColors();

  const contacts = useAppStore((s) => s.discoverContacts);
  const toggleAddContact = useAppStore((s) => s.toggleAddContact);
  const ensureConversationForContact = useAppStore(
    (s) => s.ensureConversationForContact
  );
  const loadChatData = useAppStore((s) => s.loadChatData);

  useFocusEffect(
    useCallback(() => {
      void loadChatData();
    }, [loadChatData])
  );

  const [query, setQuery] = useState("");
  const [showQrToast, setShowQrToast] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const debouncedQuery = useDebounce(query, 120);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q) ||
        c.bio.toLowerCase().includes(q)
    );
  }, [contacts, debouncedQuery]);

  const handleQrPress = () => {
    setShowQrToast(true);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setShowQrToast(false), 2200);
  };

  const handleContactAction = async (contact: DiscoverContact) => {
    setActionError(null);
    if (!contact.added) {
      await toggleAddContact(contact.id);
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

  return (
    <SafeAreaView
      edges={["top"]}
      style={[styles.safe, { backgroundColor: colors.surface }]}
    >
      <TopAppBar
        title="Discover"
        tintedIcons
        onMenuPress={() => router.push("/settings")}
        onSearchPress={() => inputRef.current?.focus()}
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
              {/* Editorial Header */}
              <View style={styles.headingBlock}>
                <InkBadge label="Directory & Connections" tone="tertiaryFixed" />
                <Text style={[styles.title, { color: colors.onSurface }]}>
                  Discover.
                </Text>
              </View>

              {/* Search & QR Code Scanner Row */}
              <View style={styles.searchRow}>
                <View
                  style={[
                    styles.searchPill,
                    { backgroundColor: colors.surfaceContainerLow },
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
                    placeholder="Find by @username"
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
                  accessibilityLabel="Scan QR Code"
                  onPress={handleQrPress}
                  style={({ pressed }) => [
                    styles.qrBtn,
                    { backgroundColor: colors.secondaryFixed },
                    pressed && { transform: [{ scale: 0.94 }] },
                  ]}
                >
                  <MaterialIcons
                    name="qr-code-scanner"
                    size={22}
                    color={colors.onSecondaryFixed}
                  />
                </Pressable>
              </View>

              {/* Suggested Contacts Header */}
              <View style={styles.sectionHeader}>
                <Text
                  style={[styles.sectionTitle, { color: colors.onSurface }]}
                >
                  Suggested contacts
                </Text>
                <InkBadge label="Curated" tone="primaryFixed" />
              </View>
            </View>
          }
          ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
          renderItem={({ item }) => (
            <ContactCard
              contact={item}
              onActionPress={() => handleContactAction(item)}
            />
          )}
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
        ) : showQrToast ? (
          <View
            style={[
              styles.toast,
              { backgroundColor: colors.tertiaryContainer },
            ]}
          >
            <Text style={[styles.toastText, { color: colors.onTertiary }]}>
              Camera ready for QR code scan
            </Text>
          </View>
        ) : null}
      </View>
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
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 40,
  },
  headingBlock: {
    gap: 8,
    marginBottom: 20,
  },
  title: {
    fontFamily: FontFamilies.display,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.64,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 28,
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
});
