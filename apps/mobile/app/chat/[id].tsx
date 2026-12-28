import React from "react";
import { StyleSheet, View } from "react-native";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { CanvasBackground } from "../../components/CanvasBackground";
import { ChatThreadPane } from "../../components/ChatThreadPane";
import { ConversationsListPane } from "../../components/ConversationsListPane";
import { DesktopSidebar } from "../../components/DesktopSidebar";
import { useResponsiveLayout } from "../../hooks/useResponsiveLayout";
import { useAppStore, useThemeColors } from "../../store/useAppStore";

export default function IndividualChatScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const { isDesktop } = useResponsiveLayout();
  const { id } = useLocalSearchParams<{ id: string }>();
  const chatId = Array.isArray(id) ? id[0] : id || "";

  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const authHydrated = useAppStore((s) => s.authHydrated);

  if (authHydrated && !isAuthenticated) {
    return <Redirect href="/(auth)/login" />;
  }

  if (isDesktop) {
    return (
      <CanvasBackground tone="surface">
        <SafeAreaView edges={["top", "bottom"]} style={styles.safe}>
          <View style={styles.desktopRow}>
            <DesktopSidebar activeRoute="index" />
            <ConversationsListPane
              desktopColumn
              selectedChatId={chatId}
              onSelectChat={(nextId) => {
                if (nextId !== chatId) {
                  router.replace(`/chat/${nextId}`);
                }
              }}
            />
            <View
              style={[
                styles.desktopChatPane,
                { backgroundColor: colors.surfaceContainerLow + "99" },
              ]}
            >
              <ChatThreadPane chatId={chatId} embedded />
            </View>
          </View>
        </SafeAreaView>
      </CanvasBackground>
    );
  }

  return (
    <CanvasBackground tone="background">
      <SafeAreaView edges={["top", "bottom"]} style={styles.safe}>
        <ChatThreadPane chatId={chatId} />
      </SafeAreaView>
    </CanvasBackground>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  desktopRow: {
    flex: 1,
    flexDirection: "row",
  },
  desktopChatPane: {
    flex: 1,
    minWidth: 0,
  },
});
