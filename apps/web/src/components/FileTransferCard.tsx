"use client";

import { Check, Download, FileUp, X } from "lucide-react";
import { triggerFileDownload } from "../services/media";
import { useAppStore } from "../store/useAppStore";
import { FileTransferItem } from "../types";
import { InkButton } from "./InkPrimitives";

function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024))
  );
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function FileTransferCard({ item }: { item: FileTransferItem }) {
  const acceptFileTransfer = useAppStore((s) => s.acceptFileTransfer);
  const rejectFileTransfer = useAppStore((s) => s.rejectFileTransfer);
  const cancelFileTransfer = useAppStore((s) => s.cancelFileTransfer);

  const pct =
    item.size > 0
      ? Math.min(100, Math.round((item.bytesTransferred / item.size) * 100))
      : 0;

  return (
    <div
      className="rounded-2xl ink-border px-3.5 py-2.5 flex items-center justify-between gap-3"
      style={{ background: "var(--ink-surface-lowest)" }}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div
          className="h-9 w-9 rounded-xl ink-border flex items-center justify-center text-white shrink-0"
          style={{ background: "var(--grad-secondary)" }}
        >
          <FileUp className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold truncate">
            {item.direction === "send" ? "Sending P2P: " : "Incoming P2P: "}
            {item.name}
          </div>
          <div className="text-[11px] opacity-75">
            {formatBytes(item.bytesTransferred)} / {formatBytes(item.size)}
            {item.status === "transferring" && item.speedBytesPerSec > 0
              ? ` • ${formatBytes(item.speedBytesPerSec)}/s`
              : ` • ${item.status.replace("_", " ")}`}
            {item.errorMessage ? ` • ${item.errorMessage}` : ""}
          </div>
          {item.status === "transferring" || item.status === "connecting" ? (
            <div className="mt-1.5 h-1.5 w-full rounded-full overflow-hidden bg-black/10 dark:bg-white/10">
              <div
                className="h-full origin-left transition-transform duration-150"
                style={{
                  transform: `scaleX(${pct / 100})`,
                  background: "var(--grad-primary)",
                }}
              />
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {item.status === "pending_accept" && item.direction === "receive" ? (
          <>
            <InkButton
              size="sm"
              variant="primary"
              onClick={() => void acceptFileTransfer(item.transferId)}
            >
              <Check className="h-3.5 w-3.5" />
              Accept
            </InkButton>
            <InkButton
              size="sm"
              variant="outline"
              onClick={() => rejectFileTransfer(item.transferId)}
            >
              <X className="h-3.5 w-3.5" />
            </InkButton>
          </>
        ) : item.status === "completed" && item.downloadUrl ? (
          <InkButton
            size="sm"
            variant="primary"
            onClick={() => triggerFileDownload(item.downloadUrl!, item.name)}
          >
            <Download className="h-3.5 w-3.5" />
            Save
          </InkButton>
        ) : item.status === "offering" ||
          item.status === "connecting" ||
          item.status === "transferring" ? (
          <InkButton
            size="sm"
            variant="outline"
            onClick={() => cancelFileTransfer(item.transferId)}
          >
            <X className="h-3.5 w-3.5" />
            Cancel
          </InkButton>
        ) : null}
      </div>
    </div>
  );
}
