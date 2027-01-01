import React from "react";
import { Pressable, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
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
    <View
      className="flex-row items-center justify-between gap-2.5 mx-4 mt-2 mb-1 px-3.5 py-2.5 rounded-2xl"
      style={{ backgroundColor: bg }}
    >
      <View className="flex-1 flex-row items-center gap-2.5 min-w-0">
        <MaterialIcons name={icon} size={18} color={fg} />
        <View className="flex-1 min-w-0 gap-[1px]">
          <Text
            className="font-heading text-xs leading-4"
            style={{ color: fg }}
            numberOfLines={1}
          >
            {title}
          </Text>
          <Text
            className="font-sans text-[11px] leading-[14px] opacity-85"
            style={{ color: fg }}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        </View>
      </View>

      {!isOffline && outboxCount > 0 && !isSyncing ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sync pending items now"
          onPress={() => void flushOutboxQueue()}
          className="px-3 py-1.5 rounded-full"
          style={({ pressed }) => [
            { backgroundColor: colors.surfaceContainerLowest },
            pressed && { opacity: 0.85 },
          ]}
        >
          <Text
            className="font-heading text-[11px] leading-[14px]"
            style={{ color: colors.primary }}
          >
            Sync
          </Text>
        </Pressable>
      ) : outboxCount > 0 ? (
        <View
          className="px-2.5 py-1 rounded-full"
          style={{ backgroundColor: colors.surfaceContainerLowest }}
        >
          <Text
            className="font-heading text-[11px] leading-[14px]"
            style={{ color: colors.onSurface }}
          >
            {outboxCount} pending
          </Text>
        </View>
      ) : null}
    </View>
  );
}
