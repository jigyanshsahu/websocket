"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCheck,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Lock,
  Pause,
  Pencil,
  Play,
  Reply,
  RotateCcw,
  SmilePlus,
  Trash2,
} from "lucide-react";
import {
  downloadAndDecryptAttachment,
  triggerFileDownload,
} from "../services/media";
import {
  formatLinkDomain,
  isSafeExternalHttpUrl,
  splitTextWithLinks,
} from "../services/links";
import {
  createVoiceClipPlayer,
  formatDurationMs,
  notifyVoicePlaybackStarted,
  registerVoicePlayer,
  unregisterVoicePlayer,
  VoiceClipPlayer,
  WAVEFORM_BAR_COUNT,
} from "../services/voiceAudio";
import { Message } from "../types";

const QUICK_REACTIONS = ["👍", "❤️", "😂", "🔥", "😮", "👏"];

function formatMsgSize(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function VoiceNoteAttachment({
  message,
  isOwn,
}: {
  message: Message;
  isOwn: boolean;
}) {
  const att = message.attachment!;
  const [sourceUrl, setSourceUrl] = useState<string | null>(
    att.localUri || null
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(att.durationMs || 0);
  const [rate, setRate] = useState<1 | 1.5 | 2>(1);

  const playerRef = useRef<VoiceClipPlayer | null>(null);
  const bars = useMemo(() => {
    if (att.waveform && att.waveform.length > 0) return att.waveform;
    return Array.from({ length: WAVEFORM_BAR_COUNT }, (_, i) =>
      Number((0.25 + ((i * 29) % 5) * 0.14).toFixed(2))
    );
  }, [att.waveform]);

  useEffect(() => {
    const id = message.id;
    registerVoicePlayer(id, () => {
      playerRef.current?.pause();
    });
    return () => {
      unregisterVoicePlayer(id);
      playerRef.current?.dispose();
      playerRef.current = null;
    };
  }, [message.id]);

  const ensurePlayer = async (): Promise<VoiceClipPlayer | null> => {
    if (playerRef.current) return playerRef.current;

    let uri = sourceUrl;
    if (!uri) {
      setLoading(true);
      setError("");
      try {
        const res = await downloadAndDecryptAttachment(att);
        uri = res.url;
        setSourceUrl(uri);
      } catch {
        setError("Could not decrypt voice note");
        setLoading(false);
        return null;
      }
      setLoading(false);
    }

    const player = createVoiceClipPlayer(uri, (st) => {
      setPlaying(st.playing);
      setCurrentMs(st.currentMs);
      if (st.durationMs > 0) setDurationMs(st.durationMs);
      if (st.didFinish) setPlaying(false);
    });
    player.setRate(rate);
    playerRef.current = player;
    return player;
  };

  const togglePlay = async () => {
    if (playing) {
      playerRef.current?.pause();
      return;
    }
    notifyVoicePlaybackStarted(message.id);
    const p = await ensurePlayer();
    p?.play();
  };

  const cycleRate = () => {
    const next: 1 | 1.5 | 2 = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
    setRate(next);
    playerRef.current?.setRate(next);
  };

  const scrubToRatio = async (ratio: number) => {
    const p = await ensurePlayer();
    if (!p || !durationMs) return;
    p.seekToMs(Math.max(0, Math.min(durationMs, ratio * durationMs)));
  };

  const progressRatio =
    durationMs > 0 ? Math.min(1, currentMs / durationMs) : 0;

  return (
    <div className="flex flex-col gap-1.5 min-w-[210px] sm:min-w-[250px] py-0.5">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => void togglePlay()}
          disabled={loading}
          aria-label={playing ? "Pause voice note" : "Play voice note"}
          className={`h-9 w-9 rounded-full ink-border flex items-center justify-center shrink-0 cursor-pointer ${
            isOwn
              ? "bg-[var(--ink-on-primary)] text-[var(--ink-on-pink-ink)]"
              : "bg-[var(--ink-secondary-container)] text-white"
          }`}
        >
          {playing ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="h-4 w-4 fill-current ml-0.5" />
          )}
        </button>

        <div className="flex-1 flex items-center gap-[3px] h-8">
          {bars.map((amp, i) => {
            const barRatio = (i + 1) / bars.length;
            const active = barRatio <= progressRatio;
            return (
              <button
                key={i}
                type="button"
                onClick={() => void scrubToRatio(i / bars.length)}
                className="flex-1 h-full flex items-center cursor-pointer"
                aria-label={`Seek waveform ${Math.round((i / bars.length) * 100)}%`}
              >
                <span
                  className="w-full rounded-full transition-colors"
                  style={{
                    height: `${Math.round(Math.max(0.18, amp) * 100)}%`,
                    background: isOwn
                      ? active
                        ? "var(--ink-on-primary)"
                        : "var(--ink-waveform-muted)"
                      : active
                      ? "var(--ink-secondary-container)"
                      : "var(--ink-outline-variant)",
                  }}
                />
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={cycleRate}
          className={`px-1.5 py-0.5 rounded-lg text-[10px] font-extrabold border cursor-pointer shrink-0 ${
            isOwn
              ? "border-white/50 text-white bg-white/15"
              : "border-[var(--ink-outline-variant)]"
          }`}
        >
          {rate}x
        </button>
      </div>

      <div className="flex items-center justify-between text-[10px] font-bold opacity-85 px-0.5">
        <span>
          {formatDurationMs(playing || currentMs > 0 ? currentMs : durationMs)}
        </span>
        {error ? (
          <span className="text-red-300">{error}</span>
        ) : loading ? (
          <span>Decrypting…</span>
        ) : (
          <span>Voice note</span>
        )}
      </div>
    </div>
  );
}

export function MessageBubble({
  message,
  isGroup,
  highlighted,
  showLinkPreviews,
  onReply,
  onEdit,
  onDelete,
  onReact,
  onRetry,
  onJumpToMessage,
  onRequestOpenLink,
  onPreviewImage,
}: {
  message: Message;
  isGroup: boolean;
  highlighted: boolean;
  showLinkPreviews: boolean;
  onReply: (msg: Message) => void;
  onEdit: (msg: Message) => void;
  onDelete: (msg: Message) => void;
  onReact: (msg: Message, emoji: string) => void;
  onRetry: (msg: Message) => void;
  onJumpToMessage: (messageId: string) => void;
  onRequestOpenLink: (url: string) => void;
  onPreviewImage: (url: string, name: string) => void;
}) {
  const [reactPickerOpen, setReactPickerOpen] = useState(false);
  const [decryptedUrl, setDecryptedUrl] = useState<string | null>(
    message.attachment?.localUri || null
  );
  const [attLoading, setAttLoading] = useState(false);
  const [attError, setAttError] = useState("");

  const att = message.attachment;
  const isImage = Boolean(att && att.mimeType.startsWith("image/"));
  const isVoice = Boolean(
    att &&
      (att.mimeType.startsWith("audio/") ||
        (att.waveform && att.waveform.length > 0))
  );

  // Eagerly decrypt inline image thumbnails once visible
  useEffect(() => {
    if (!att || !isImage || decryptedUrl || !att.objectKey) return;
    let active = true;
    setAttLoading(true);
    downloadAndDecryptAttachment(att)
      .then((res) => {
        if (active) setDecryptedUrl(res.url);
      })
      .catch(() => {
        if (active) setAttError("Could not decrypt image");
      })
      .finally(() => {
        if (active) setAttLoading(false);
      });
    return () => {
      active = false;
    };
  }, [att, isImage, decryptedUrl]);

  const handleDownloadFile = async () => {
    if (!att) return;
    if (decryptedUrl) {
      triggerFileDownload(decryptedUrl, att.name);
      return;
    }
    setAttLoading(true);
    setAttError("");
    try {
      const res = await downloadAndDecryptAttachment(att);
      setDecryptedUrl(res.url);
      triggerFileDownload(res.url, att.name);
    } catch {
      setAttError("Decryption failed");
    } finally {
      setAttLoading(false);
    }
  };

  if (message.messageType === "system") {
    return (
      <div className="my-2 flex justify-center">
        <span
          className="px-3 py-1 rounded-full text-[11px] font-bold opacity-80 border border-[var(--ink-outline-variant)]"
          style={{ background: "var(--ink-surface-low)" }}
        >
          {message.text}
        </span>
      </div>
    );
  }

  const isOwn = message.isOwn;
  const isDeleted = Boolean(message.deletedAt);
  const textSegments = splitTextWithLinks(message.text || "");

  return (
    <div
      id={`msg-${message.id}`}
      className={`group flex flex-col ${
        isOwn ? "items-end" : "items-start"
      } my-1 px-1 transition-colors duration-300 ${
        highlighted ? "ring-2 ring-[var(--ink-secondary)] rounded-2xl p-1.5 bg-[var(--ink-secondary-fixed)]/40" : ""
      }`}
    >
      <div className={`flex items-end gap-1.5 max-w-[88%] sm:max-w-[74%] ${isOwn ? "flex-row-reverse" : "flex-row"}`}>
        <div
          className={`relative rounded-2xl px-4 py-3 text-sm font-medium leading-relaxed stitch-comic-sm ${
            isOwn
              ? "text-white rounded-br-sm"
              : "rounded-bl-sm"
          }`}
          style={
            isOwn
              ? { background: "var(--grad-outgoing)" }
              : {
                  background: "var(--grad-incoming-bubble)",
                  color: "var(--ink-on-surface)",
                }
          }
        >
          {isGroup && !isOwn && message.senderName ? (
            <div className="text-[11px] font-extrabold text-[var(--ink-secondary)] mb-0.5">
              {message.senderName}
            </div>
          ) : null}

          {message.replyTo ? (
            <button
              type="button"
              onClick={() => onJumpToMessage(message.replyTo!.id)}
              className={`w-full text-left mb-2 px-2.5 py-1.5 rounded-xl border-l-4 text-xs cursor-pointer ${
                isOwn
                  ? "bg-black/20 border-white/80 text-white"
                  : "bg-black/5 dark:bg-white/5 border-[var(--ink-secondary-container)]"
              }`}
            >
              <div className="font-extrabold truncate opacity-90">
                {message.replyTo.isOwn ? "You" : "Reply"}
              </div>
              <div className="truncate opacity-80">
                {message.replyTo.deletedAt
                  ? "Message deleted"
                  : message.replyTo.text}
              </div>
            </button>
          ) : null}

          {message.e2eeLocked ? (
            <div className="flex items-center gap-1.5 text-xs font-semibold opacity-80 italic">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>{message.text}</span>
            </div>
          ) : isDeleted ? (
            <span className="italic opacity-70 text-xs">
              This message was deleted
            </span>
          ) : (
            <>
              {att ? (
                <div className="mb-1.5">
                  {isVoice ? (
                    <VoiceNoteAttachment message={message} isOwn={isOwn} />
                  ) : isImage ? (
                    <div className="rounded-xl overflow-hidden border border-black/15">
                      {decryptedUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewImage(decryptedUrl, att.name)
                          }
                          className="block cursor-pointer"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={decryptedUrl}
                            alt={att.name}
                            className="max-h-64 max-w-full object-cover rounded-xl"
                          />
                        </button>
                      ) : (
                        <div className="h-36 w-52 flex items-center justify-center text-xs font-bold bg-black/10">
                          {attError ||
                            (attLoading ? "Decrypting image..." : att.name)}
                        </div>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleDownloadFile()}
                      className={`w-full flex items-center gap-2.5 p-2.5 rounded-xl border text-left cursor-pointer ${
                        isOwn
                          ? "bg-black/20 border-white/30 text-white"
                          : "bg-black/5 dark:bg-white/5 border-[var(--ink-outline-variant)]"
                      }`}
                    >
                      <FileText className="h-5 w-5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold truncate">
                          {att.name}
                        </div>
                        <div className="text-[10px] opacity-80">
                          {formatMsgSize(att.sizeBytes)}
                          {attLoading ? " • Decrypting..." : ""}
                          {attError ? ` • ${attError}` : ""}
                        </div>
                      </div>
                      <Download className="h-4 w-4 shrink-0" />
                    </button>
                  )}
                </div>
              ) : null}

              {message.text ? (
                <div className="whitespace-pre-wrap break-words">
                  {textSegments.map((seg, i) =>
                    seg.type === "link" ? (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          if (isSafeExternalHttpUrl(seg.value)) {
                            onRequestOpenLink(seg.value);
                          }
                        }}
                        className={`underline font-bold cursor-pointer inline ${
                          isOwn ? "text-white" : "text-[var(--ink-secondary)]"
                        }`}
                      >
                        {seg.value}
                      </button>
                    ) : (
                      <React.Fragment key={i}>{seg.value}</React.Fragment>
                    )
                  )}
                </div>
              ) : null}

              {showLinkPreviews &&
              message.linkPreview &&
              isSafeExternalHttpUrl(message.linkPreview.url) ? (
                <button
                  type="button"
                  onClick={() => onRequestOpenLink(message.linkPreview!.url)}
                  className={`mt-2 w-full text-left rounded-xl p-2.5 border transition-opacity hover:opacity-90 cursor-pointer ${
                    isOwn
                      ? "bg-black/20 border-white/30 text-white"
                      : "bg-[var(--ink-surface-low)] border-[var(--ink-outline-variant)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold opacity-80">
                    <span>
                      {message.linkPreview.siteName ||
                        formatLinkDomain(message.linkPreview.url)}
                    </span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </div>
                  <div className="text-xs font-extrabold mt-0.5 line-clamp-2">
                    {message.linkPreview.title}
                  </div>
                  {message.linkPreview.description ? (
                    <div className="text-[11px] opacity-80 line-clamp-2 mt-0.5">
                      {message.linkPreview.description}
                    </div>
                  ) : null}
                </button>
              ) : null}
            </>
          )}

          {/* Timestamp + Status Ticks */}
          <div className="mt-1 flex items-center justify-end gap-1 text-[10px] font-semibold opacity-80">
            {message.editedAt && !isDeleted ? (
              <span>(edited)</span>
            ) : null}
            <span>{message.timestamp}</span>
            {isOwn && !isDeleted ? (
              message.status === "sending" ? (
                <Clock className="h-3 w-3" />
              ) : message.status === "failed" ? (
                <button
                  type="button"
                  onClick={() => onRetry(message)}
                  className="text-yellow-200 underline flex items-center gap-0.5 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Retry
                </button>
              ) : message.status === "read" ? (
                <CheckCheck className="h-3.5 w-3.5 text-pink-200" />
              ) : message.status === "delivered" ? (
                <CheckCheck className="h-3.5 w-3.5" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )
            ) : null}
          </div>
        </div>

        {/* Hover/Focus Action Toolbar */}
        {!isDeleted && !message.e2eeLocked ? (
          <div className="relative opacity-70 sm:opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 shrink-0 pb-1">
            <button
              type="button"
              onClick={() => setReactPickerOpen((v) => !v)}
              title="React"
              className="h-7 w-7 rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
            >
              <SmilePlus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onReply(message)}
              title="Reply"
              className="h-7 w-7 rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
            >
              <Reply className="h-3.5 w-3.5" />
            </button>
            {isOwn && !message.attachment ? (
              <button
                type="button"
                onClick={() => onEdit(message)}
                title="Edit"
                className="h-7 w-7 rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            ) : null}
            {isOwn ? (
              <button
                type="button"
                onClick={() => onDelete(message)}
                title="Delete"
                className="h-7 w-7 rounded-full hover:bg-red-500/15 text-[var(--ink-error)] flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            ) : null}

            {reactPickerOpen ? (
              <div
                className={`absolute bottom-8 z-20 flex items-center gap-1 p-1.5 rounded-full ink-border ink-shadow-sm ${
                  isOwn ? "right-0" : "left-0"
                }`}
                style={{ background: "var(--ink-surface-lowest)" }}
              >
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      setReactPickerOpen(false);
                      onReact(message, emoji);
                    }}
                    className="h-7 w-7 rounded-full hover:scale-125 transition-transform flex items-center justify-center cursor-pointer text-sm"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Reactions Pill Strip */}
      {message.reactions && message.reactions.length > 0 ? (
        <div className="flex flex-wrap gap-1 mt-1 px-1">
          {message.reactions.map((r) => (
            <button
              key={r.emoji}
              type="button"
              onClick={() => onReact(message, r.emoji)}
              className={`px-2 py-0.5 rounded-full text-xs font-bold border flex items-center gap-1 cursor-pointer ${
                r.reactedByMe
                  ? "ink-border"
                  : "border-[var(--ink-outline-variant)]"
              }`}
              style={{
                background: r.reactedByMe
                  ? "var(--ink-secondary-fixed)"
                  : "var(--ink-surface-lowest)",
              }}
            >
              <span>{r.emoji}</span>
              <span>{r.count}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
