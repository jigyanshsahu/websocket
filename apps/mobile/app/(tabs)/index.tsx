import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { CanvasBackground } from "../../components/CanvasBackground";
import { ChatThreadPane } from "../../components/ChatThreadPane";
import {
  ConversationsListPane,
  ConversationsListPaneHandle,
} from "../../components/ConversationsListPane";
import { TopAppBar } from "../../components/TopAppBar";
import { FontFamilies, inkShadow, Radii } from "../../constants/theme";
import { useResponsiveLayout } from "../../hooks/useResponsiveLayout";
import { useAppStore, useThemeColors } from "../../store/useAppStore";

export default function ConversationsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const { isDesktop } = useResponsiveLayout();
  const conversations = useAppStore((s) => s.conversations);
  const loadChatData = useAppStore((s) => s.loadChatData);
  const markChatRead = useAppStore((s) => s.markChatRead);

  const listRef = useRef<ConversationsListPaneHandle>(null);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void loadChatData();
    }, [loadChatData])
  );

  useEffect(() => {
    if (!isDesktop) return;
    if (
      conversations.length > 0 &&
      (!selectedChatId || !conversations.some((c) => c.id === selectedChatId))
    ) {
      setSelectedChatId(conversations[0].id);
    }
  }, [isDesktop, conversations, selectedChatId]);

  if (isDesktop) {
    return (
      <CanvasBackground tone="surface">
        <SafeAreaView edges={["top"]} style={styles.safe}>
          <View style={styles.desktopSplit}>
            <ConversationsListPane
              ref={listRef}
              desktopColumn
              selectedChatId={selectedChatId}
              onSelectChat={(chatId) => {
                markChatRead(chatId);
                setSelectedChatId(chatId);
              }}
            />

            <View
              style={[
                styles.desktopRightPane,
                { backgroundColor: colors.surfaceContainerLow + "45" },
              ]}
            >
              {selectedChatId ? (
                <ChatThreadPane chatId={selectedChatId} embedded />
              ) : (
                <View style={styles.emptyDesktopWrap}>
                  <View
                    style={[
                      styles.emptyDesktopCard,
                      { backgroundColor: colors.surfaceContainerLowest },
                      inkShadow("md", colors.ink),
                    ]}
                  >
                    <View
                      style={[
                        styles.emptyDesktopIcon,
                        { backgroundColor: colors.primaryFixed },
                      ]}
                    >
                      <MaterialIcons
                        name="chat-bubble-outline"
                        size={28}
                        color={colors.primary}
                      />
                    </View>
                    <Text
                      style={[
                        styles.emptyDesktopTitle,
                        { color: colors.onSurface },
                      ]}
                    >
                      Pick a conversation
                    </Text>
                    <Text
                      style={[
                        styles.emptyDesktopSub,
                        { color: colors.onSurfaceVariant },
                      ]}
                    >
                      Select a thread on the left or discover someone new to
                      start an encrypted chat.
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => router.push("/(tabs)/discover")}
                      style={({ pressed }) => [
                        styles.discoverBtn,
                        { backgroundColor: colors.primaryContainer },
                        pressed && { opacity: 0.9 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.discoverBtnText,
                          { color: colors.onPrimary },
                        ]}
                      >
                        Discover People
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          </View>
        </SafeAreaView>
      </CanvasBackground>
    );
  }

  return (
    <CanvasBackground tone="background">
      <SafeAreaView edges={["top"]} style={styles.safe}>
        <TopAppBar
          title="Conversations"
          onMenuPress={() => router.push("/settings")}
          onSearchPress={() => listRef.current?.focusSearch()}
        />

        <ConversationsListPane
          ref={listRef}
          onSelectChat={(chatId) => {
            router.push(`/chat/${chatId}`);
          }}
        />
      </SafeAreaView>
    </CanvasBackground>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  desktopSplit: {
    flex: 1,
    flexDirection: "row",
  },
  desktopRightPane: {
    flex: 1,
    minWidth: 0,
  },
  emptyDesktopWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
  },
  emptyDesktopCard: {
    maxWidth: 380,
    width: "100%",
    borderRadius: Radii.xxl,
    padding: 28,
    alignItems: "center",
    gap: 10,
  },
  emptyDesktopIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyDesktopTitle: {
    fontFamily: FontFamilies.display,
    fontSize: 22,
  },
  emptyDesktopSub: {
    fontFamily: FontFamilies.body,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  discoverBtn: {
    marginTop: 8,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: Radii.full,
  },
  discoverBtnText: {
    fontFamily: FontFamilies.heading,
    fontSize: 14,
  },
});
