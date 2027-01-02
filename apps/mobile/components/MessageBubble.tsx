import React, { useEffect, useId, useRef, useState } from "react";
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
import { splitTextWithLinks } from "../services/links";
import { downloadAndDecryptAttachment } from "../services/media";
import {
  createVoiceClipPlayer,
  formatDurationMs,
  normalizeWaveformPeaks,
  notifyVoicePlaybackStarted,
  registerVoicePlayer,
  unregisterVoicePlayer,
  VoiceClipPlayer,
} from "../services/voiceAudio";
import { useAppStore, useThemeColors } from "../store/useAppStore";
import { Message } from "../types";

interface MessageBubbleProps {
  message: Message;
  peerName?: string;
  isGroup?: boolean;
  showSenderName?: boolean;
  showMeta?: boolean;
  highlighted?: boolean;
  onRetry?: (message: Message) => void;
  onLongPress?: (message: Message) => void;
  onReactionPress?: (message: Message, emoji: string) => void;
  onOpenLink?: (url: string) => void;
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
  highlighted = false,
  onRetry,
  onLongPress,
  onReactionPress,
  onOpenLink,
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
  const isAudioAttachment = Boolean(
    attachment && attachment.mimeType.startsWith("audio/")
  );

  const playerInstanceId = useId();
  const [decryptedUrl, setDecryptedUrl] = useState<string | null>(
    attachment?.localUri || null
  );
  const [decryptingMedia, setDecryptingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const audioPlayerRef = useRef<VoiceClipPlayer | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioPosMs, setAudioPosMs] = useState(0);
  const [audioDurMs, setAudioDurMs] = useState(attachment?.durationMs ?? 0);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const [trackWidth, setTrackWidth] = useState(140);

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

  useEffect(() => {
    registerVoicePlayer(playerInstanceId, () => {
      audioPlayerRef.current?.pause();
    });
    return () => {
      unregisterVoicePlayer(playerInstanceId);
      audioPlayerRef.current?.dispose();
      audioPlayerRef.current = null;
    };
  }, [playerInstanceId]);

  const ensureAudioPlayer = (uri: string): VoiceClipPlayer => {
    if (audioPlayerRef.current) return audioPlayerRef.current;
    const player = createVoiceClipPlayer(uri, (st) => {
      setAudioPlaying(st.playing);
      setAudioPosMs(st.didFinish ? 0 : st.currentMs);
      if (st.durationMs > 0) setAudioDurMs(st.durationMs);
    });
    player.setRate(playbackRate);
    audioPlayerRef.current = player;
    return player;
  };

  const handleToggleVoicePlay = async () => {
    if (!attachment) return;
    if (audioPlaying && audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      return;
    }

    let playableUri = decryptedUrl;
    if (!playableUri) {
      if (attachment.objectKey.startsWith("pending:")) {
        setMediaError("Voice note waiting to upload");
        return;
      }
      try {
        setDecryptingMedia(true);
        setMediaError(null);
        const { url } = await downloadAndDecryptAttachment(attachment);
        playableUri = url;
        setDecryptedUrl(url);
      } catch (err) {
        setMediaError(
          err instanceof Error ? err.message : "Could not decrypt voice note"
        );
        return;
      } finally {
        setDecryptingMedia(false);
      }
    }

    if (!playableUri) return;
    const player = ensureAudioPlayer(playableUri);
    notifyVoicePlaybackStarted(playerInstanceId);
    player.play();
  };

  const handleSeekVoice = (locationX: number) => {
    const totalMs = audioDurMs || attachment?.durationMs || 0;
    if (totalMs <= 0 || trackWidth <= 0) return;
    const ratio = Math.min(1, Math.max(0, locationX / trackWidth));
    const targetMs = Math.round(ratio * totalMs);
    setAudioPosMs(targetMs);
    if (audioPlayerRef.current) {
      audioPlayerRef.current.seekToMs(targetMs);
    }
  };

  const handleCyclePlaybackRate = () => {
    const nextRate: 1 | 1.5 | 2 =
      playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1;
    setPlaybackRate(nextRate);
    audioPlayerRef.current?.setRate(nextRate);
  };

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
      ? colors.secondaryContainer
      : colors.outline;

  const bubbleBg = isDeleted
    ? colors.surfaceContainerLow
    : isFailed
    ? colors.errorContainer
    : isPending
    ? colors.tertiaryFixed
    : isOwn
    ? colors.secondaryContainer
    : colors.surfaceContainerLowest;

  const textColor = isDeleted
    ? colors.outline
    : isFailed
    ? colors.onErrorContainer
    : isPending
    ? colors.onTertiaryFixed
    : isOwn
    ? colors.onSecondaryContainer
    : colors.onSurface;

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
        highlighted && { borderWidth: 2, borderColor: colors.tertiary },
        inkShadow("sm", colors.ink),
      ]}
    >
      {!isDeleted && message.replyTo ? (
        <View
          style={[
            styles.replyBox,
            {
              backgroundColor: colors.surfaceContainerLowest + "AA",
              borderLeftColor: colors.secondaryContainer,
            },
          ]}
        >
          <Text
            style={[styles.replySender, { color: colors.secondary }]}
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
                  <ActivityIndicator size="small" color={colors.secondaryContainer} />
                ) : (
                  <Text style={[styles.mediaError, { color: colors.error }]}>
                    {mediaError || "Encrypted image"}
                  </Text>
                )}
              </View>
            )
          ) : isAudioAttachment ? (
            <View
              style={[
                styles.voicePlayerCard,
                {
                  backgroundColor: isOwn
                    ? colors.surfaceContainerLowest + "35"
                    : colors.surfaceContainerLowest + "C4",
                },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  audioPlaying ? "Pause voice note" : "Play voice note"
                }
                disabled={decryptingMedia}
                onPress={() => void handleToggleVoicePlay()}
                style={({ pressed }) => [
                  styles.voicePlayBtn,
                  {
                    backgroundColor: isOwn
                      ? colors.onSecondaryContainer
                      : colors.secondaryContainer,
                  },
                  pressed && { transform: [{ scale: 0.94 }] },
                ]}
              >
                {decryptingMedia ? (
                  <ActivityIndicator
                    size="small"
                    color={
                      isOwn ? colors.secondaryContainer : colors.onPrimary
                    }
                  />
                ) : (
                  <MaterialIcons
                    name={audioPlaying ? "pause" : "play-arrow"}
                    size={20}
                    color={
                      isOwn ? colors.secondaryContainer : colors.onPrimary
                    }
                  />
                )}
              </Pressable>

              <View style={styles.voiceCenterCol}>
                <Pressable
                  onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
                  onPress={(e) => {
                    const lx = e.nativeEvent.locationX;
                    if (typeof lx === "number") handleSeekVoice(lx);
                  }}
                  style={styles.voiceBarsRow}
                >
                  {(attachment.waveform && attachment.waveform.length > 0
                    ? attachment.waveform
                    : normalizeWaveformPeaks([], 32)
                  ).map((peak, idx, arr) => {
                    const total = audioDurMs || attachment.durationMs || 0;
                    const progress =
                      total > 0 ? Math.min(1, audioPosMs / total) : 0;
                    const isFilled =
                      audioPosMs > 0 && idx / Math.max(1, arr.length) <= progress;
                    return (
                      <View
                        key={idx}
                        style={[
                          styles.voiceWaveBar,
                          {
                            height: Math.max(4, Math.round(peak * 24)),
                            backgroundColor: isFilled
                              ? isOwn
                                ? colors.onSecondaryContainer
                                : colors.secondaryContainer
                              : isOwn
                              ? colors.onSecondaryContainer + "55"
                              : colors.secondaryContainer + "45",
                          },
                        ]}
                      />
                    );
                  })}
                </Pressable>

                <View style={styles.voiceMetaRow}>
                  <Text
                    style={[
                      styles.voiceDurationText,
                      {
                        color: isOwn
                          ? colors.onSecondaryContainer
                          : colors.onSurfaceVariant,
                      },
                    ]}
                  >
                    {mediaError
                      ? mediaError
                      : audioPlaying || audioPosMs > 0
                      ? `${formatDurationMs(audioPosMs)} / ${formatDurationMs(
                          audioDurMs || attachment.durationMs || 0
                        )}`
                      : formatDurationMs(
                          audioDurMs || attachment.durationMs || 0
                        )}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Playback speed"
                    onPress={handleCyclePlaybackRate}
                    style={[
                      styles.speedPill,
                      {
                        backgroundColor: isOwn
                          ? colors.onSecondaryContainer + "25"
                          : colors.secondaryFixed,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.speedPillText,
                        {
                          color: isOwn
                            ? colors.onSecondaryContainer
                            : colors.secondary,
                        },
                      ]}
                    >
                      {playbackRate}x
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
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
                color={colors.secondary}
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

      {isDeleted ? (
        <Text style={[styles.text, { color: textColor }, styles.deletedText]}>
          Message deleted
        </Text>
      ) : message.text ? (
        <Text style={[styles.text, { color: textColor }]}>
          {splitTextWithLinks(message.text).map((seg, idx) =>
            seg.type === "link" ? (
              <Text
                key={idx}
                onPress={() => onOpenLink?.(seg.value)}
                style={[
                  styles.inlineLink,
                  {
                    color: isOwn ? colors.onSecondaryContainer : colors.secondary,
                  },
                ]}
              >
                {seg.value}
              </Text>
            ) : (
              <Text key={idx}>{seg.value}</Text>
            )
          )}
        </Text>
      ) : null}

      {!isDeleted && message.linkPreview ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Preview ${message.linkPreview.domain}`}
          onPress={() => onOpenLink?.(message.linkPreview!.url)}
          style={({ pressed }) => [
            styles.linkPreviewCard,
            {
              backgroundColor: isOwn
                ? colors.surfaceContainerLowest + "30"
                : colors.surfaceContainerLow,
              borderLeftColor: isOwn
                ? colors.onSecondaryContainer
                : colors.secondaryContainer,
            },
            pressed && { opacity: 0.86 },
          ]}
        >
          <View style={styles.linkPreviewTop}>
            <Text
              style={[
                styles.linkPreviewDomain,
                {
                  color: isOwn ? colors.onSecondaryContainer : colors.secondary,
                },
              ]}
              numberOfLines={1}
            >
              {message.linkPreview.siteName || message.linkPreview.domain}
            </Text>
            <MaterialIcons
              name="open-in-new"
              size={13}
              color={isOwn ? colors.onSecondaryContainer : colors.secondary}
            />
          </View>
          <Text
            style={[
              styles.linkPreviewTitle,
              {
                color: isOwn ? colors.onSecondaryContainer : colors.onSurface,
              },
            ]}
            numberOfLines={2}
          >
            {message.linkPreview.title}
          </Text>
          {message.linkPreview.description ? (
            <Text
              style={[
                styles.linkPreviewDesc,
                {
                  color: isOwn
                    ? colors.onSecondaryContainer + "CC"
                    : colors.onSurfaceVariant,
                },
              ]}
              numberOfLines={2}
            >
              {message.linkPreview.description}
            </Text>
          ) : null}
        </Pressable>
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
          style={[styles.groupSenderLabel, { color: colors.secondary }]}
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
                    ? colors.secondaryFixed
                    : colors.surfaceContainerLow,
                  borderColor: r.reactedByMe ? colors.secondaryContainer : colors.outlineVariant,
                },
              ]}
            >
              <Text style={styles.reactionEmoji}>{r.emoji}</Text>
              <Text
                style={[
                  styles.reactionCount,
                  {
                    color: r.reactedByMe
                      ? colors.onSecondaryFixed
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
  voicePlayerCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: Radii.xl,
    minWidth: 224,
  },
  voicePlayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  voiceCenterCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  voiceBarsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 2,
    height: 26,
  },
  voiceWaveBar: {
    width: 3,
    borderRadius: 2,
  },
  voiceMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  voiceDurationText: {
    fontFamily: FontFamilies.heading,
    fontSize: 11,
  },
  speedPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radii.full,
  },
  speedPillText: {
    fontFamily: FontFamilies.heading,
    fontSize: 10,
  },
  inlineLink: {
    textDecorationLine: "underline",
    fontFamily: FontFamilies.bodySemi,
  },
  linkPreviewCard: {
    borderLeftWidth: 3,
    borderRadius: Radii.lg,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
  },
  linkPreviewTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  linkPreviewDomain: {
    flex: 1,
    fontFamily: FontFamilies.heading,
    fontSize: 10,
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  linkPreviewTitle: {
    fontFamily: FontFamilies.bodyBold,
    fontSize: 13,
    lineHeight: 17,
  },
  linkPreviewDesc: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
    lineHeight: 16,
  },
});
