import { Platform } from "react-native";
import { FileTransferItem } from "../types";
import { getIceServers } from "./iceConfig";
import { SocketEvent, socketService } from "./socket";

const CHUNK_SIZE = 64 * 1024; // 64 KB chunks for safe SCTP framing
const HIGH_WATER_MARK = 1024 * 1024; // 1 MB send buffer ceiling
const LOW_WATER_THRESHOLD = 256 * 1024; // 256 KB resume threshold
const MEMORY_FALLBACK_LIMIT = 250 * 1024 * 1024; // 250 MB cap when disk streaming unavailable

interface FileSystemWritableLike {
  write: (data: ArrayBuffer) => Promise<void>;
  close: () => Promise<void>;
  abort?: () => Promise<void>;
}

interface TransferSession {
  transferId: string;
  conversationId: string;
  peerId: string;
  direction: "send" | "receive";
  name: string;
  size: number;
  mimeType: string;
  file?: File;
  writable?: FileSystemWritableLike;
  memoryChunks?: ArrayBuffer[];
  pc?: RTCPeerConnection;
  dc?: RTCDataChannel;
  targetSocketId?: string;
  pendingIce: RTCIceCandidateInit[];
  remoteDescSet: boolean;
  cancelled: boolean;
  bytesTransferred: number;
  startedAt: number;
  lastProgressEmitAt: number;
}

type TransferUpdateListener = (patch: Partial<FileTransferItem> & { transferId: string }) => void;

class WebRtcTransferManager {
  private sessions = new Map<string, TransferSession>();
  private listeners = new Set<TransferUpdateListener>();

  onUpdate(listener: TransferUpdateListener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitUpdate(patch: Partial<FileTransferItem> & { transferId: string }) {
    this.listeners.forEach((fn) => {
      try {
        fn(patch);
      } catch {
        // Isolate subscriber errors
      }
    });
  }

  isSupported(): boolean {
    return (
      Platform.OS === "web" &&
      typeof RTCPeerConnection !== "undefined" &&
      typeof File !== "undefined"
    );
  }

  hasFileSystemAccess(): boolean {
    return (
      Platform.OS === "web" &&
      typeof window !== "undefined" &&
      typeof (window as unknown as { showSaveFilePicker?: unknown })
        .showSaveFilePicker === "function"
    );
  }

  async startFileSend(opts: {
    conversationId: string;
    peerId: string;
    file: File;
  }): Promise<FileTransferItem> {
    if (!this.isSupported()) {
      throw new Error("WebRTC file transfer is only supported in web browsers.");
    }

    const transferId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const mimeType = opts.file.type || "application/octet-stream";
    const session: TransferSession = {
      transferId,
      conversationId: opts.conversationId,
      peerId: opts.peerId,
      direction: "send",
      name: opts.file.name,
      size: opts.file.size,
      mimeType,
      file: opts.file,
      pendingIce: [],
      remoteDescSet: false,
      cancelled: false,
      bytesTransferred: 0,
      startedAt: Date.now(),
      lastProgressEmitAt: 0,
    };
    this.sessions.set(transferId, session);

    socketService.sendSignal({
      type: "rtc:file-offer",
      conversationId: opts.conversationId,
      transferId,
      name: opts.file.name,
      size: opts.file.size,
      mimeType,
    });

    return {
      transferId,
      conversationId: opts.conversationId,
      peerId: opts.peerId,
      direction: "send",
      name: opts.file.name,
      size: opts.file.size,
      mimeType,
      bytesTransferred: 0,
      speedBytesPerSec: 0,
      status: "offering",
      createdAt: new Date().toISOString(),
    };
  }

  registerIncomingOffer(event: {
    transferId: string;
    conversationId: string;
    fromUserId: string;
    fromSocketId?: string;
    name: string;
    size: number;
    mimeType: string;
  }): FileTransferItem {
    const session: TransferSession = {
      transferId: event.transferId,
      conversationId: event.conversationId,
      peerId: event.fromUserId,
      direction: "receive",
      name: event.name,
      size: event.size,
      mimeType: event.mimeType || "application/octet-stream",
      targetSocketId: event.fromSocketId,
      pendingIce: [],
      remoteDescSet: false,
      cancelled: false,
      bytesTransferred: 0,
      startedAt: Date.now(),
      lastProgressEmitAt: 0,
    };
    this.sessions.set(event.transferId, session);

    return {
      transferId: event.transferId,
      conversationId: event.conversationId,
      peerId: event.fromUserId,
      direction: "receive",
      name: event.name,
      size: event.size,
      mimeType: session.mimeType,
      bytesTransferred: 0,
      speedBytesPerSec: 0,
      status: "pending_accept",
      createdAt: new Date().toISOString(),
    };
  }

  async acceptIncomingTransfer(transferId: string): Promise<void> {
    const session = this.sessions.get(transferId);
    if (!session || session.direction !== "receive") return;

    if (!this.isSupported()) {
      this.failSession(transferId, "WebRTC is not supported on this device.");
      return;
    }

    // Must request File System Access inside user gesture before any long await
    if (this.hasFileSystemAccess()) {
      try {
        const picker = (
          window as unknown as {
            showSaveFilePicker: (opts: {
              suggestedName: string;
            }) => Promise<{ createWritable: () => Promise<FileSystemWritableLike> }>;
          }
        ).showSaveFilePicker;
        const handle = await picker({ suggestedName: session.name });
        session.writable = await handle.createWritable();
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return; // User cancelled save dialog; keep pending
        }
        // Fall through to memory fallback if allowed
      }
    }

    if (!session.writable) {
      if (session.size > MEMORY_FALLBACK_LIMIT) {
        this.failSession(
          transferId,
          "Files over 250 MB require Chrome or Edge with File System Access."
        );
        socketService.sendSignal({
          type: "rtc:file-reject",
          conversationId: session.conversationId,
          transferId,
          targetSocketId: session.targetSocketId,
        });
        return;
      }
      session.memoryChunks = [];
    }

    this.emitUpdate({ transferId, status: "connecting" });
    socketService.sendSignal({
      type: "rtc:file-accept",
      conversationId: session.conversationId,
      transferId,
      targetSocketId: session.targetSocketId,
    });
  }

  rejectIncomingTransfer(transferId: string) {
    const session = this.sessions.get(transferId);
    if (!session) return;
    socketService.sendSignal({
      type: "rtc:file-reject",
      conversationId: session.conversationId,
      transferId,
      targetSocketId: session.targetSocketId,
    });
    this.cleanupSession(transferId);
    this.emitUpdate({ transferId, status: "rejected" });
  }

  cancelTransfer(transferId: string) {
    const session = this.sessions.get(transferId);
    if (!session) return;
    session.cancelled = true;
    socketService.sendSignal({
      type: "rtc:file-cancel",
      conversationId: session.conversationId,
      transferId,
      targetSocketId: session.targetSocketId,
    });
    this.cleanupSession(transferId);
    this.emitUpdate({ transferId, status: "cancelled" });
  }

  async handleSignal(event: SocketEvent) {
    if (event.type === "rtc:file-accept") {
      const session = this.sessions.get(event.transferId);
      if (!session || session.direction !== "send" || session.cancelled) return;
      session.targetSocketId = event.fromSocketId;
      await this.initiateSenderConnection(session);
      return;
    }

    if (event.type === "rtc:file-reject") {
      const session = this.sessions.get(event.transferId);
      if (!session) return;
      this.cleanupSession(event.transferId);
      this.emitUpdate({ transferId: event.transferId, status: "rejected" });
      return;
    }

    if (event.type === "rtc:file-cancel") {
      const session = this.sessions.get(event.transferId);
      if (!session) return;
      session.cancelled = true;
      this.cleanupSession(event.transferId);
      this.emitUpdate({ transferId: event.transferId, status: "cancelled" });
      return;
    }

    if (event.type === "rtc:error" && event.transferId) {
      this.failSession(event.transferId, event.message);
      return;
    }

    if (event.type === "rtc:offer" && event.purpose === "file" && event.transferId) {
      const session = this.sessions.get(event.transferId);
      if (!session || session.direction !== "receive" || session.cancelled) return;
      session.targetSocketId = event.fromSocketId || session.targetSocketId;
      await this.handleReceiverOffer(session, event.sdp as RTCSessionDescriptionInit);
      return;
    }

    if (event.type === "rtc:answer" && event.purpose === "file" && event.transferId) {
      const session = this.sessions.get(event.transferId);
      if (!session || !session.pc) return;
      await session.pc.setRemoteDescription(
        new RTCSessionDescription(event.sdp as RTCSessionDescriptionInit)
      );
      session.remoteDescSet = true;
      await this.flushIceCandidates(session);
      return;
    }

    if (event.type === "rtc:ice" && event.purpose === "file" && event.transferId) {
      const session = this.sessions.get(event.transferId);
      if (!session) return;
      const candidate = event.candidate as RTCIceCandidateInit;
      if (session.pc && session.remoteDescSet) {
        await session.pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      } else {
        session.pendingIce.push(candidate);
      }
    }
  }

  private async createPeerConnection(session: TransferSession): Promise<RTCPeerConnection> {
    const iceServers = await getIceServers();
    const pc = new RTCPeerConnection({ iceServers });
    session.pc = pc;

    pc.onicecandidate = (ev) => {
      if (ev.candidate && !session.cancelled) {
        socketService.sendSignal({
          type: "rtc:ice",
          conversationId: session.conversationId,
          transferId: session.transferId,
          purpose: "file",
          targetSocketId: session.targetSocketId,
          candidate: ev.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (
        (pc.connectionState === "failed" || pc.connectionState === "closed") &&
        !session.cancelled &&
        session.bytesTransferred < session.size
      ) {
        this.failSession(session.transferId, "Peer connection lost during transfer.");
      }
    };

    return pc;
  }

  private async flushIceCandidates(session: TransferSession) {
    if (!session.pc) return;
    while (session.pendingIce.length > 0) {
      const c = session.pendingIce.shift()!;
      await session.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
    }
  }

  private async initiateSenderConnection(session: TransferSession) {
    this.emitUpdate({ transferId: session.transferId, status: "connecting" });
    const pc = await this.createPeerConnection(session);
    const dc = pc.createDataChannel("file-transfer", { ordered: true });
    dc.binaryType = "arraybuffer";
    dc.bufferedAmountLowThreshold = LOW_WATER_THRESHOLD;
    session.dc = dc;

    dc.onopen = () => {
      void this.streamFileChunks(session);
    };
    dc.onerror = () => {
      if (!session.cancelled) {
        this.failSession(session.transferId, "Data channel error.");
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socketService.sendSignal({
      type: "rtc:offer",
      conversationId: session.conversationId,
      transferId: session.transferId,
      purpose: "file",
      targetSocketId: session.targetSocketId,
      sdp: pc.localDescription?.toJSON() ?? offer,
    });
  }

  private async handleReceiverOffer(
    session: TransferSession,
    sdp: RTCSessionDescriptionInit
  ) {
    const pc = await this.createPeerConnection(session);
    pc.ondatachannel = (ev) => {
      const dc = ev.channel;
      dc.binaryType = "arraybuffer";
      session.dc = dc;
      this.attachReceiverChannel(session, dc);
    };

    await pc.setRemoteDescription(new RTCSessionDescription(sdp));
    session.remoteDescSet = true;
    await this.flushIceCandidates(session);

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socketService.sendSignal({
      type: "rtc:answer",
      conversationId: session.conversationId,
      transferId: session.transferId,
      purpose: "file",
      targetSocketId: session.targetSocketId,
      sdp: pc.localDescription?.toJSON() ?? answer,
    });
  }

  private async streamFileChunks(session: TransferSession) {
    const { dc, file } = session;
    if (!dc || !file) return;

    session.startedAt = Date.now();
    this.emitUpdate({ transferId: session.transferId, status: "transferring" });

    dc.send(
      JSON.stringify({
        kind: "meta",
        transferId: session.transferId,
        name: session.name,
        size: session.size,
        mimeType: session.mimeType,
      })
    );

    try {
      let offset = 0;
      while (offset < file.size) {
        if (session.cancelled || dc.readyState !== "open") {
          return;
        }

        if (dc.bufferedAmount >= HIGH_WATER_MARK) {
          await new Promise<void>((resolve) => {
            const onLow = () => {
              dc.removeEventListener("bufferedamountlow", onLow);
              dc.removeEventListener("close", onClose);
              resolve();
            };
            const onClose = () => {
              dc.removeEventListener("bufferedamountlow", onLow);
              dc.removeEventListener("close", onClose);
              resolve();
            };
            dc.addEventListener("bufferedamountlow", onLow);
            dc.addEventListener("close", onClose);
          });
          if (session.cancelled || dc.readyState !== "open") return;
        }

        const nextEnd = Math.min(offset + CHUNK_SIZE, file.size);
        const buf = await file.slice(offset, nextEnd).arrayBuffer();
        dc.send(buf);
        offset = nextEnd;
        session.bytesTransferred = offset;
        this.emitThrottledProgress(session);
      }

      dc.send(
        JSON.stringify({
          kind: "eof",
          transferId: session.transferId,
          totalBytes: file.size,
        })
      );

      this.emitUpdate({
        transferId: session.transferId,
        bytesTransferred: file.size,
        status: "completed",
      });
      setTimeout(() => this.cleanupSession(session.transferId), 1500);
    } catch (err) {
      if (!session.cancelled) {
        this.failSession(
          session.transferId,
          err instanceof Error ? err.message : "Failed while streaming file."
        );
      }
    }
  }

  private attachReceiverChannel(session: TransferSession, dc: RTCDataChannel) {
    let writeQueue = Promise.resolve();
    session.startedAt = Date.now();
    this.emitUpdate({ transferId: session.transferId, status: "transferring" });

    dc.onmessage = (ev) => {
      if (session.cancelled) return;

      if (typeof ev.data === "string") {
        let msg: { kind?: string; totalBytes?: number };
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }

        if (msg.kind === "eof") {
          writeQueue = writeQueue.then(async () => {
            if (session.cancelled) return;
            if (session.writable) {
              await session.writable.close();
              session.writable = undefined;
              this.emitUpdate({
                transferId: session.transferId,
                bytesTransferred: session.size,
                status: "completed",
                savedToDisk: true,
              });
            } else if (session.memoryChunks) {
              const blob = new Blob(session.memoryChunks, {
                type: session.mimeType,
              });
              session.memoryChunks = undefined;
              const downloadUrl = URL.createObjectURL(blob);
              this.emitUpdate({
                transferId: session.transferId,
                bytesTransferred: session.size,
                status: "completed",
                downloadUrl,
              });
            }
            this.cleanupSession(session.transferId);
          });
        }
        return;
      }

      const chunkPromise =
        ev.data instanceof Blob
          ? ev.data.arrayBuffer()
          : Promise.resolve(ev.data as ArrayBuffer);

      writeQueue = writeQueue
        .then(async () => {
          if (session.cancelled) return;
          const buf = await chunkPromise;
          if (session.writable) {
            await session.writable.write(buf);
          } else if (session.memoryChunks) {
            session.memoryChunks.push(buf);
          }
          session.bytesTransferred += buf.byteLength;
          this.emitThrottledProgress(session);
        })
        .catch((err) => {
          if (!session.cancelled) {
            this.failSession(
              session.transferId,
              err instanceof Error ? err.message : "Failed writing incoming chunk."
            );
          }
        });
    };
  }

  private emitThrottledProgress(session: TransferSession) {
    const now = Date.now();
    if (
      now - session.lastProgressEmitAt < 150 &&
      session.bytesTransferred < session.size
    ) {
      return;
    }
    session.lastProgressEmitAt = now;
    const elapsedSec = Math.max(0.1, (now - session.startedAt) / 1000);
    const speedBytesPerSec = Math.round(session.bytesTransferred / elapsedSec);
    this.emitUpdate({
      transferId: session.transferId,
      bytesTransferred: session.bytesTransferred,
      speedBytesPerSec,
      status: "transferring",
    });
  }

  private failSession(transferId: string, errorMessage: string) {
    this.cleanupSession(transferId);
    this.emitUpdate({ transferId, status: "failed", errorMessage });
  }

  private cleanupSession(transferId: string) {
    const session = this.sessions.get(transferId);
    if (!session) return;
    if (session.writable?.abort) {
      void session.writable.abort().catch(() => {});
      session.writable = undefined;
    }
    session.memoryChunks = undefined;
    try {
      session.dc?.close();
    } catch {
      // Ignore
    }
    try {
      session.pc?.close();
    } catch {
      // Ignore
    }
    this.sessions.delete(transferId);
  }
}

export const webrtcTransferManager = new WebRtcTransferManager();
