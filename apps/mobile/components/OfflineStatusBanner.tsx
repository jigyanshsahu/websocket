import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { FontFamilies, Radii } from "../constants/theme";
import { useAppStore, useThemeColors } from "../store/useAppStore";

function formatSyncedLabel(iso: string | null): string {
  if (!iso) return "Cached locally";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Cached locally";
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (diffSec < 60) return "Synced just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Synced ${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `Synced ${diffHrs}h ago`;
  return `Synced ${d.toLocaleDateString([], { month: "short", day: "numeric" })}`;
}

export function OfflineStatusBanner() {
  const colors = useThemeColors();
  const isOnline = useAppStore((s) => s.isOnline);
  const outboxCount = useAppStore((s) => s.outboxQueue.length);
  const isSyncing = useAppStore((s) => s.isSyncingOutbox);
  const lastSyncedAt = useAppStore((s) => s.lastSyncedAt);
  const flushOutboxQueue = useAppStore((s) => s.flushOutboxQueue);

  if (isOnline && outboxCount === 0 && !isSyncing) {
    return null;
  }

  const isOffline = !isOnline;
  const bg = isOffline ? colors.tertiaryFixed : colors.secondaryFixed;
  const fg = isOffline ? colors.onTertiaryFixed : colors.onSecondaryFixed;
  const icon: keyof typeof MaterialIcons.glyphMap = isOffline
    ? "cloud-off"
    : isSyncing
    ? "sync"
    : "cloud-upload";

  const title = isOffline
    ? "Offline mode · Reading cached data"
    : isSyncing
    ? `Syncing ${outboxCount} pending ${outboxCount === 1 ? "item" : "items"}…`
    : `${outboxCount} pending ${outboxCount === 1 ? "item" : "items"} waiting to send`;

  const subtitle = isOffline
    ? outboxCount > 0
      ? `${outboxCount} queued ${outboxCount === 1 ? "action" : "actions"} will send automatically`
      : formatSyncedLabel(lastSyncedAt)
    : "Tap to sync now";

  return (
    <View style={[styles.banner, { backgroundColor: bg }]}>
      <View style={styles.left}>
        <MaterialIcons name={icon} size={18} color={fg} />
        <View style={styles.textWrap}>
          <Text style={[styles.title, { color: fg }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[styles.subtitle, { color: fg }]} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
      </View>

      {!isOffline && outboxCount > 0 && !isSyncing ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sync pending items now"
          onPress={() => void flushOutboxQueue()}
          style={({ pressed }) => [
            styles.syncBtn,
            { backgroundColor: colors.surfaceContainerLowest },
            pressed && { opacity: 0.85 },
          ]}
        >
          <Text style={[styles.syncBtnText, { color: colors.primary }]}>
            Sync
          </Text>
        </Pressable>
      ) : outboxCount > 0 ? (
        <View
          style={[
            styles.countPill,
            { backgroundColor: colors.surfaceContainerLowest },
          ]}
        >
          <Text style={[styles.countText, { color: colors.onSurface }]}>
            {outboxCount} pending
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radii.xl,
  },
  left: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 0,
  },
  textWrap: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  title: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
    lineHeight: 16,
  },
  subtitle: {
    fontFamily: FontFamilies.body,
    fontSize: 11,
    lineHeight: 14,
    opacity: 0.85,
  },
  syncBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.full,
  },
  syncBtnText: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
  },
  countPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.full,
  },
  countText: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
  },
});
