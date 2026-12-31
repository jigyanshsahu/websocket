import { MessageAttachment } from "../types";
import { apiService } from "./api";
import {
  decryptAttachmentBytes,
  encryptAttachmentBytes,
  fromBase64,
  toBase64,
} from "./crypto";

export const MAX_PERSISTENT_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MB

const decryptedObjectUrlCache = new Map<string, string>();

export function bytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
  return `data:${mimeType};base64,${toBase64(bytes)}`;
}

export function rawBytesToBase64(bytes: Uint8Array): string {
  return toBase64(bytes);
}

export function base64ToRawBytes(b64: string): Uint8Array {
  return fromBase64(b64);
}

export async function readFileAsBytes(fileOrUri: File | string): Promise<Uint8Array> {
  if (typeof fileOrUri !== "string") {
    const buf = await fileOrUri.arrayBuffer();
    return new Uint8Array(buf);
  }
  const res = await fetch(fileOrUri);
  if (!res.ok) {
    throw new Error("Could not read selected file");
  }
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

export async function encryptAndUploadAttachment(params: {
  rawBytes: Uint8Array;
  name: string;
  mimeType: string;
  durationMs?: number;
  waveform?: number[];
}): Promise<MessageAttachment> {
  if (params.rawBytes.length === 0) {
    throw new Error("Cannot attach an empty file");
  }
  if (params.rawBytes.length > MAX_PERSISTENT_ATTACHMENT_BYTES) {
    throw new Error("File exceeds 25 MB limit. Use P2P WebRTC transfer for larger files.");
  }

  const { encryptedBytes, fileKey, fileNonce } = encryptAttachmentBytes(
    params.rawBytes
  );
  const presigned = await apiService.presignMediaUpload(
    encryptedBytes.length,
    params.mimeType
  );

  const uploadBody = new Uint8Array(encryptedBytes);
  const uploadRes = await fetch(presigned.uploadUrl, {
    method: presigned.method || "PUT",
    headers: presigned.headers,
    body: uploadBody,
  });
  if (!uploadRes.ok) {
    throw new Error(`Attachment upload failed (${uploadRes.status})`);
  }

  return {
    objectKey: presigned.objectKey,
    name: params.name,
    mimeType: params.mimeType || "application/octet-stream",
    sizeBytes: params.rawBytes.length,
    fileKey,
    fileNonce,
    ...(params.durationMs !== undefined ? { durationMs: params.durationMs } : {}),
    ...(params.waveform && params.waveform.length > 0
      ? { waveform: params.waveform }
      : {}),
  };
}

export async function downloadAndDecryptAttachment(
  attachment: MessageAttachment
): Promise<{ url: string; bytes: Uint8Array }> {
  const cachedUrl = decryptedObjectUrlCache.get(attachment.objectKey);
  if (cachedUrl) {
    return { url: cachedUrl, bytes: new Uint8Array(0) };
  }

  const { downloadUrl } = await apiService.presignMediaDownload(
    attachment.objectKey
  );
  const res = await fetch(downloadUrl);
  if (!res.ok) {
    throw new Error(`Failed to download attachment (${res.status})`);
  }
  const encryptedBuf = new Uint8Array(await res.arrayBuffer());
  const plainBytes = decryptAttachmentBytes(
    encryptedBuf,
    attachment.fileKey,
    attachment.fileNonce
  );

  const copy = new Uint8Array(plainBytes.byteLength);
  copy.set(plainBytes);
  const blob = new Blob([copy.buffer], {
    type: attachment.mimeType || "application/octet-stream",
  });
  const url = URL.createObjectURL(blob);
  decryptedObjectUrlCache.set(attachment.objectKey, url);

  return { url, bytes: plainBytes };
}

export function triggerFileDownload(url: string, fileName: string) {
  if (typeof document === "undefined") return;
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName || "download";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
