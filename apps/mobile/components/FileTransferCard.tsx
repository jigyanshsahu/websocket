import React from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { FontFamilies, inkShadow, Radii } from "../constants/theme";
import { useThemeColors } from "../store/useAppStore";
import { FileTransferItem } from "../types";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

interface FileTransferCardProps {
  transfer: FileTransferItem;
  onAccept: (transferId: string) => void;
  onReject: (transferId: string) => void;
  onCancel: (transferId: string) => void;
}

export function FileTransferCard({
  transfer,
  onAccept,
  onReject,
  onCancel,
}: FileTransferCardProps) {
  const colors = useThemeColors();
  const isVideo = transfer.mimeType.startsWith("video/");
  const pct =
    transfer.size > 0
      ? Math.min(100, Math.round((transfer.bytesTransferred / transfer.size) * 100))
      : 0;

  const statusText = (() => {
    switch (transfer.status) {
      case "offering":
        return "Waiting for recipient to accept...";
      case "pending_accept":
        return "Incoming P2P transfer";
      case "connecting":
        return "Establishing WebRTC DataChannel...";
      case "transferring":
        return `${formatBytes(transfer.bytesTransferred)} / ${formatBytes(
          transfer.size
        )} (${pct}%)${
          transfer.speedBytesPerSec > 0
            ? ` • ${formatBytes(transfer.speedBytesPerSec)}/s`
            : ""
        }`;
      case "completed":
        return transfer.savedToDisk
          ? "Saved directly to disk via P2P"
          : "Transfer complete";
      case "rejected":
        return "Declined";
      case "cancelled":
        return "Cancelled";
      case "failed":
        return transfer.errorMessage || "Transfer failed";
    }
  })();

  const canCancel =
    transfer.status === "offering" ||
    transfer.status === "connecting" ||
    transfer.status === "transferring";

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surfaceContainerLow,
          borderColor: colors.ink,
        },
        inkShadow("sm", colors.ink),
      ]}
    >
      <View style={styles.topRow}>
        <View
          style={[
            styles.iconCircle,
            { backgroundColor: colors.primaryFixed },
          ]}
        >
          <MaterialIcons
            name={isVideo ? "movie" : "insert-drive-file"}
            size={20}
            color={colors.primary}
          />
        </View>

        <View style={styles.meta}>
          <Text
            style={[styles.fileName, { color: colors.onSurface }]}
            numberOfLines={1}
          >
            {transfer.name}
          </Text>
          <Text style={[styles.subText, { color: colors.onSurfaceVariant }]}>
            {formatBytes(transfer.size)} •{" "}
            {transfer.direction === "send" ? "Sending" : "Receiving"}
          </Text>
        </View>
      </View>

      {transfer.status === "transferring" || transfer.status === "completed" ? (
        <View
          style={[
            styles.progressTrack,
            { backgroundColor: colors.surfaceContainerHigh },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${pct}%`,
                backgroundColor:
                  transfer.status === "completed"
                    ? colors.secondary
                    : colors.primary,
              },
            ]}
          />
        </View>
      ) : null}

      <Text
        style={[
          styles.statusText,
          {
            color:
              transfer.status === "failed"
                ? colors.error
                : colors.onSurfaceVariant,
          },
        ]}
      >
        {statusText}
      </Text>

      {transfer.status === "pending_accept" ? (
        <View style={styles.actionsRow}>
          <Pressable
            onPress={() => onReject(transfer.transferId)}
            style={[
              styles.actionBtn,
              { backgroundColor: colors.tertiaryFixed },
            ]}
          >
            <Text
              style={[styles.actionLabel, { color: colors.onTertiaryFixed }]}
            >
              Decline
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onAccept(transfer.transferId)}
            style={[
              styles.actionBtn,
              { backgroundColor: colors.secondaryContainer },
            ]}
          >
            <Text
              style={[
                styles.actionLabel,
                { color: colors.onSecondaryContainer },
              ]}
            >
              Accept & Save
            </Text>
          </Pressable>
        </View>
      ) : null}

      {canCancel ? (
        <View style={styles.actionsRow}>
          <Pressable
            onPress={() => onCancel(transfer.transferId)}
            style={[
              styles.actionBtn,
              { backgroundColor: colors.tertiaryFixed },
            ]}
          >
            <Text
              style={[styles.actionLabel, { color: colors.onTertiaryFixed }]}
            >
              Cancel
            </Text>
          </Pressable>
        </View>
      ) : null}

      {transfer.status === "completed" &&
      transfer.downloadUrl &&
      Platform.OS === "web" ? (
        <View style={styles.actionsRow}>
          <Pressable
            onPress={() => {
              if (typeof document !== "undefined") {
                const a = document.createElement("a");
                a.href = transfer.downloadUrl!;
                a.download = transfer.name;
                a.click();
              }
            }}
            style={[
              styles.actionBtn,
              { backgroundColor: colors.primaryFixed },
            ]}
          >
            <Text style={[styles.actionLabel, { color: colors.onPrimaryFixed }]}>
              Download File
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radii.xl,
    borderWidth: 1.5,
    padding: 12,
    gap: 8,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  meta: {
    flex: 1,
    minWidth: 0,
  },
  fileName: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 13,
  },
  subText: {
    fontFamily: FontFamilies.body,
    fontSize: 11,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 3,
  },
  statusText: {
    fontFamily: FontFamilies.bodySemi,
    fontSize: 11,
  },
  actionsRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
  },
  actionBtn: {
    borderRadius: Radii.full,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  actionLabel: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
  },
});
