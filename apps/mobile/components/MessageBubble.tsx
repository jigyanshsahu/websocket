import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { FontFamilies, InkGradients, inkShadow, Radii, webGradient } from "../constants/theme";
import { downloadAndDecryptAttachment } from "../services/media";
import { useAppStore, useThemeColors } from "../store/useAppStore";
import { Message } from "../types";

interface MessageBubbleProps {
  message: Message;
  peerName?: string;
  isGroup?: boolean;
  showSenderName?: boolean;
  showMeta?: boolean;
  onRetry?: (message: Message) => void;
  onLongPress?: (message: Message) => void;
  onReactionPress?: (message: Message, emoji: string) => void;
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function MessageBubble({
  message,
  peerName = "Contact",
  isGroup = false,
  showSenderName = false,
  showMeta = true,
  onRetry,
  onLongPress,
  onReactionPress,
}: MessageBubbleProps) {
  const colors = useThemeColors();
  const appearance = useAppStore((s) => s.settings.appearance);
  const grads = appearance === "dark" ? InkGradients.dark : InkGradients.light;
  const isSystem = message.messageType === "system";
  const isOwn = message.isOwn;
  const isDeleted = Boolean(message.deletedAt);
  const isFailed = isOwn && message.status === "failed";
  const isPending = isOwn && message.status === "pending";

  const attachment = !isDeleted ? message.attachment : undefined;
  const isImageAttachment = Boolean(
    attachment && attachment.mimeType.startsWith("image/")
  );

  const [decryptedUrl, setDecryptedUrl] = useState<string | null>(
    attachment?.localUri || null
  );
  const [decryptingMedia, setDecryptingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  useEffect(() => {
    if (!attachment) {
      setDecryptedUrl(null);
      return;
    }
    if (attachment.localUri) {
      setDecryptedUrl(attachment.localUri);
      return;
    }
    if (
      !isImageAttachment ||
      !attachment.objectKey ||
      attachment.objectKey.startsWith("pending:") ||
      !attachment.fileKey
    ) {
      return;
    }

    let cancelled = false;
    setDecryptingMedia(true);
    setMediaError(null);
    void downloadAndDecryptAttachment(attachment)
      .then(({ url }) => {
        if (!cancelled) {
          setDecryptedUrl(url);
          setDecryptingMedia(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setMediaError(
            err instanceof Error ? err.message : "Could not load image"
          );
          setDecryptingMedia(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    attachment?.objectKey,
    attachment?.localUri,
    attachment?.fileKey,
    isImageAttachment,
  ]);

  const handleDownloadFile = async () => {
    if (!attachment || attachment.objectKey.startsWith("pending:")) return;
    try {
      setDecryptingMedia(true);
      setMediaError(null);
      const { url } = await downloadAndDecryptAttachment(attachment);
      setDecryptedUrl(url);
      if (Platform.OS === "web" && typeof document !== "undefined") {
        const a = document.createElement("a");
        a.href = url;
        a.download = attachment.name || "attachment";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        await Linking.openURL(url);
      }
    } catch (err) {
      setMediaError(
        err instanceof Error ? err.message : "Could not download attachment"
      );
    } finally {
      setDecryptingMedia(false);
    }
  };

  const statusIcon: keyof typeof MaterialIcons.glyphMap =
    message.status === "failed"
      ? "error-outline"
      : message.status === "pending"
      ? "cloud-queue"
      : message.status === "sending"
      ? "schedule"
      : message.status === "read" || message.status === "delivered"
      ? "done-all"
      : "done";

  const statusColor =
    message.status === "failed"
      ? colors.error
      : message.status === "pending"
      ? colors.tertiary
      : message.status === "read"
      ? colors.secondary
      : message.status === "delivered"
      ? colors.primary
      : colors.outline;

  const bubbleBg = isDeleted
    ? colors.surfaceContainerLow
    : isFailed
    ? colors.errorContainer
    : isPending
    ? colors.tertiaryFixed
    : isOwn
    ? colors.secondaryContainer
    : colors.primaryFixed;

  const textColor = isDeleted
    ? colors.outline
    : isFailed
    ? colors.onErrorContainer
    : isPending
    ? colors.onTertiaryFixed
    : isOwn
    ? colors.onSecondaryContainer
    : colors.onPrimaryFixed;

  const useOwnGradient = isOwn && !isDeleted && !isFailed && !isPending;

  if (isSystem) {
    return (
      <View style={styles.systemWrap}>
        <View
          style={[
            styles.systemPill,
            {
              backgroundColor: colors.surfaceContainerLow,
              borderColor: colors.outlineVariant + "50",
            },
          ]}
        >
          <Text
            style={[styles.systemText, { color: colors.onSurfaceVariant }]}
          >
            {message.text}
          </Text>
        </View>
      </View>
    );
  }

  const bubbleContent = (
    <View
      style={[
        styles.bubble,
        { backgroundColor: bubbleBg },
        useOwnGradient && webGradient(grads.outgoingBubble),
        isOwn ? styles.ownCorners : styles.otherCorners,
        inkShadow("sm", colors.ink),
      ]}
    >
      {!isDeleted && message.replyTo ? (
        <View
          style={[
            styles.replyBox,
            {
              backgroundColor: colors.surfaceContainerLowest + "AA",
              borderLeftColor: colors.primary,
            },
          ]}
        >
          <Text
            style={[styles.replySender, { color: colors.primary }]}
            numberOfLines={1}
          >
            {message.replyTo.isOwn ? "You" : peerName}
          </Text>
          <Text
            style={[styles.replyText, { color: colors.onSurfaceVariant }]}
            numberOfLines={1}
          >
            {message.replyTo.deletedAt
              ? "Message deleted"
              : message.replyTo.text || "Attachment"}
          </Text>
        </View>
      ) : null}

      {attachment ? (
        <View style={styles.attachmentWrap}>
          {isImageAttachment ? (
            decryptedUrl ? (
              <Pressable onPress={() => void handleDownloadFile()}>
                <Image
                  source={{ uri: decryptedUrl }}
                  style={styles.imagePreview}
                  resizeMode="cover"
                />
              </Pressable>
            ) : (
              <View
                style={[
                  styles.imagePlaceholder,
                  { backgroundColor: colors.surfaceContainerLowest + "88" },
                ]}
              >
                {decryptingMedia ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Text style={[styles.mediaError, { color: colors.error }]}>
                    {mediaError || "Encrypted image"}
                  </Text>
                )}
              </View>
            )
          ) : (
            <Pressable
              onPress={() => void handleDownloadFile()}
              style={[
                styles.fileChip,
                { backgroundColor: colors.surfaceContainerLowest + "BB" },
              ]}
            >
              <MaterialIcons
                name={decryptingMedia ? "hourglass-top" : "insert-drive-file"}
                size={20}
                color={colors.primary}
              />
              <View style={styles.fileMeta}>
                <Text
                  style={[styles.fileName, { color: colors.onSurface }]}
                  numberOfLines={1}
                >
                  {attachment.name}
                </Text>
                <Text
                  style={[styles.fileSize, { color: colors.onSurfaceVariant }]}
                >
                  {formatFileSize(attachment.sizeBytes)}
                  {attachment.objectKey.startsWith("pending:")
                    ? " · Pending upload"
                    : " · Tap to decrypt"}
                </Text>
              </View>
            </Pressable>
          )}
        </View>
      ) : null}

      {isDeleted || message.text ? (
        <Text
          style={[
            styles.text,
            { color: textColor },
            isDeleted && styles.deletedText,
          ]}
        >
          {isDeleted ? "Message deleted" : message.text}
        </Text>
      ) : null}
    </View>
  );

  const reactions = !isDeleted ? message.reactions ?? [] : [];

  return (
    <View
      style={[
        styles.wrapper,
        isOwn ? styles.alignEnd : styles.alignStart,
      ]}
    >
      {isGroup && !isOwn && showSenderName && !isDeleted ? (
        <Text
          style={[styles.groupSenderLabel, { color: colors.primary }]}
          numberOfLines={1}
        >
          {message.senderName || peerName}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          isFailed
            ? "Retry sending message"
            : isPending
            ? "Pending message queued for sync"
            : "Message options"
        }
        onPress={() => {
          if ((isFailed || isPending) && onRetry) {
            onRetry(message);
          } else if (onLongPress && !isDeleted) {
            onLongPress(message);
          }
        }}
        onLongPress={() => {
          if (onLongPress && !isDeleted) onLongPress(message);
        }}
        style={({ pressed }) => [pressed && { opacity: 0.9 }]}
      >
        {bubbleContent}
      </Pressable>

      {reactions.length > 0 ? (
        <View
          style={[
            styles.reactionsRow,
            isOwn ? styles.metaEnd : styles.metaStart,
          ]}
        >
          {reactions.map((r) => (
            <Pressable
              key={r.emoji}
              onPress={() => onReactionPress?.(message, r.emoji)}
              style={[
                styles.reactionPill,
                {
                  backgroundColor: r.reactedByMe
                    ? colors.primaryFixed
                    : colors.surfaceContainerLow,
                  borderColor: r.reactedByMe ? colors.primary : colors.outlineVariant,
                },
              ]}
            >
              <Text style={styles.reactionEmoji}>{r.emoji}</Text>
              <Text
                style={[
                  styles.reactionCount,
                  {
                    color: r.reactedByMe
                      ? colors.onPrimaryFixed
                      : colors.onSurfaceVariant,
                  },
                ]}
              >
                {r.count}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {showMeta || isFailed || isPending || Boolean(message.editedAt) ? (
        <View style={[styles.meta, isOwn ? styles.metaEnd : styles.metaStart]}>
          {message.ciphertext && !isDeleted ? (
            <MaterialIcons
              name={message.e2eeLocked ? "lock" : "verified-user"}
              size={11}
              color={message.e2eeLocked ? colors.tertiary : colors.outline}
            />
          ) : null}
          <Text
            style={[
              styles.time,
              {
                color: isFailed
                  ? colors.error
                  : isPending
                  ? colors.tertiary
                  : colors.outline,
              },
            ]}
          >
            {isFailed
              ? message.errorMessage || "Failed — tap to retry"
              : isPending
              ? `${message.timestamp} · Pending`
              : `${message.timestamp}${
                  message.editedAt && !isDeleted ? " · Edited" : ""
                }`}
          </Text>
          {isOwn && !isDeleted ? (
            <MaterialIcons name={statusIcon} size={15} color={statusColor} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 4,
    maxWidth: "82%",
  },
  alignStart: {
    alignSelf: "flex-start",
    alignItems: "flex-start",
  },
  alignEnd: {
    alignSelf: "flex-end",
    alignItems: "flex-end",
  },
  bubble: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radii.xl,
    gap: 6,
  },
  ownCorners: {
    borderTopRightRadius: Radii.sm,
  },
  otherCorners: {
    borderTopLeftRadius: Radii.sm,
  },
  replyBox: {
    borderLeftWidth: 3,
    borderRadius: Radii.md,
    paddingHorizontal: 8,
    paddingVertical: 5,
    gap: 1,
  },
  replySender: {
    fontFamily: FontFamilies.heading,
    fontSize: 10,
    lineHeight: 13,
  },
  replyText: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    lineHeight: 16,
  },
  attachmentWrap: {
    gap: 4,
  },
  imagePreview: {
    width: 210,
    height: 170,
    borderRadius: Radii.lg,
  },
  imagePlaceholder: {
    width: 210,
    height: 110,
    borderRadius: Radii.lg,
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
  },
  mediaError: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    textAlign: "center",
  },
  fileChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: Radii.lg,
    minWidth: 180,
  },
  fileMeta: {
    flex: 1,
    minWidth: 0,
  },
  fileName: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 13,
    lineHeight: 17,
  },
  fileSize: {
    fontFamily: FontFamilies.body,
    fontSize: 11,
    lineHeight: 14,
  },
  text: {
    fontFamily: FontFamilies.body,
    fontSize: 14,
    lineHeight: 20,
  },
  deletedText: {
    fontStyle: "italic",
  },
  reactionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
    marginTop: 2,
  },
  reactionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.full,
    borderWidth: 1,
  },
  reactionEmoji: {
    fontSize: 12,
  },
  reactionCount: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
  },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metaStart: {
    paddingLeft: 4,
  },
  metaEnd: {
    paddingRight: 4,
  },
  time: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
  },
  groupSenderLabel: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
    lineHeight: 14,
    paddingLeft: 6,
    marginBottom: 2,
  },
  systemWrap: {
    alignItems: "center",
    paddingVertical: 4,
  },
  systemPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radii.full,
    borderWidth: 1,
    maxWidth: "85%",
  },
  systemText: {
    fontFamily: FontFamilies.bodySemi,
    fontSize: 12,
    lineHeight: 16,
    textAlign: "center",
  },
});
