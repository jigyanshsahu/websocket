import { Platform } from "react-native";
import { ActiveCallState, CallMode } from "../types";
import { getIceServers } from "./iceConfig";
import { SocketEvent, socketService } from "./socket";

type CallStateListener = (call: ActiveCallState | null) => void;
type StreamsListener = (streams: {
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
}) => void;
type P2pDataListener = (payload: {
  conversationId: string;
  fromUserId: string;
  data: unknown;
}) => void;

const RING_TIMEOUT_MS = 45_000;

class WebRtcCallManager {
  private pc: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private callState: ActiveCallState | null = null;
  private targetSocketId: string | undefined = undefined;
  private pendingIce: RTCIceCandidateInit[] = [];
  private remoteDescSet = false;
  private ringTimer: ReturnType<typeof setTimeout> | null = null;

  private callListeners = new Set<CallStateListener>();
  private streamListeners = new Set<StreamsListener>();
  private dataListeners = new Set<P2pDataListener>();

  constructor() {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.addEventListener("beforeunload", () => {
        if (this.callState && this.callState.status !== "idle") {
          socketService.sendSignal({
            type: "rtc:call-hangup",
            conversationId: this.callState.conversationId,
            callId: this.callState.callId,
            targetSocketId: this.targetSocketId,
          });
        }
      });
    }
  }

  isSupported(): boolean {
    return (
      Platform.OS === "web" &&
      typeof RTCPeerConnection !== "undefined" &&
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia)
    );
  }

  onCallState(listener: CallStateListener) {
    this.callListeners.add(listener);
    listener(this.callState);
    return () => {
      this.callListeners.delete(listener);
    };
  }

  onStreams(listener: StreamsListener) {
    this.streamListeners.add(listener);
    listener({
      localStream: this.localStream,
      remoteStream: this.remoteStream,
    });
    return () => {
      this.streamListeners.delete(listener);
    };
  }

  onP2pData(listener: P2pDataListener) {
    this.dataListeners.add(listener);
    return () => {
      this.dataListeners.delete(listener);
    };
  }

  getStreams() {
    return { localStream: this.localStream, remoteStream: this.remoteStream };
  }

  private setCallState(next: ActiveCallState | null) {
    this.callState = next;
    this.callListeners.forEach((fn) => {
      try {
        fn(next);
      } catch {
        // Isolate subscriber errors
      }
    });
  }

  private emitStreams() {
    const payload = {
      localStream: this.localStream,
      remoteStream: this.remoteStream,
    };
    this.streamListeners.forEach((fn) => {
      try {
        fn(payload);
      } catch {
        // Isolate subscriber errors
      }
    });
  }

  private clearRingTimer() {
    if (this.ringTimer) {
      clearTimeout(this.ringTimer);
      this.ringTimer = null;
    }
  }

  async startCall(opts: {
    conversationId: string;
    peerId: string;
    peerName: string;
    peerUsername: string;
    peerAvatar: string;
    mode: CallMode;
  }) {
    if (!this.isSupported()) {
      throw new Error("Audio/video calls require a WebRTC-capable browser.");
    }
    if (this.callState) {
      throw new Error("Already in an active call.");
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video:
        opts.mode === "video"
          ? { width: { ideal: 1280 }, height: { ideal: 720 } }
          : false,
    });

    const callId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `call-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    this.localStream = stream;
    this.remoteStream = new MediaStream();
    this.targetSocketId = undefined;
    this.emitStreams();

    this.setCallState({
      callId,
      conversationId: opts.conversationId,
      peerId: opts.peerId,
      peerName: opts.peerName,
      peerUsername: opts.peerUsername,
      peerAvatar: opts.peerAvatar,
      mode: opts.mode,
      status: "outgoing",
      muted: false,
      cameraEnabled: opts.mode === "video",
      p2pDataReady: false,
    });

    socketService.sendSignal({
      type: "rtc:call-invite",
      conversationId: opts.conversationId,
      callId,
      mode: opts.mode,
    });

    this.clearRingTimer();
    this.ringTimer = setTimeout(() => {
      if (this.callState?.callId === callId && this.callState.status === "outgoing") {
        this.hangup("No answer");
      }
    }, RING_TIMEOUT_MS);
  }

  receiveInvite(opts: {
    callId: string;
    conversationId: string;
    peerId: string;
    peerName: string;
    peerUsername: string;
    peerAvatar: string;
    mode: CallMode;
    fromSocketId?: string;
  }): boolean {
    if (this.callState) {
      socketService.sendSignal({
        type: "rtc:call-reject",
        conversationId: opts.conversationId,
        callId: opts.callId,
        reason: "busy",
        targetSocketId: opts.fromSocketId,
      });
      return false;
    }

    this.targetSocketId = opts.fromSocketId;
    this.setCallState({
      callId: opts.callId,
      conversationId: opts.conversationId,
      peerId: opts.peerId,
      peerName: opts.peerName,
      peerUsername: opts.peerUsername,
      peerAvatar: opts.peerAvatar,
      mode: opts.mode,
      status: "incoming",
      muted: false,
      cameraEnabled: opts.mode === "video",
      p2pDataReady: false,
    });

    this.clearRingTimer();
    this.ringTimer = setTimeout(() => {
      if (
        this.callState?.callId === opts.callId &&
        this.callState.status === "incoming"
      ) {
        this.cleanup();
      }
    }, RING_TIMEOUT_MS);

    return true;
  }

  async acceptIncomingCall() {
    const current = this.callState;
    if (!current || current.status !== "incoming") return;
    if (!this.isSupported()) {
      this.rejectIncomingCall("unsupported");
      return;
    }

    this.clearRingTimer();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video:
        current.mode === "video"
          ? { width: { ideal: 1280 }, height: { ideal: 720 } }
          : false,
    });

    this.localStream = stream;
    this.remoteStream = new MediaStream();
    this.emitStreams();

    this.setCallState({ ...current, status: "connecting" });
    socketService.sendSignal({
      type: "rtc:call-accept",
      conversationId: current.conversationId,
      callId: current.callId,
      targetSocketId: this.targetSocketId,
    });
  }

  rejectIncomingCall(reason = "declined") {
    const current = this.callState;
    if (!current) return;
    socketService.sendSignal({
      type: "rtc:call-reject",
      conversationId: current.conversationId,
      callId: current.callId,
      reason,
      targetSocketId: this.targetSocketId,
    });
    this.cleanup();
  }

  hangup(errorMessage?: string) {
    const current = this.callState;
    if (!current) return;
    socketService.sendSignal({
      type: "rtc:call-hangup",
      conversationId: current.conversationId,
      callId: current.callId,
      targetSocketId: this.targetSocketId,
    });
    if (errorMessage) {
      this.cleanup(errorMessage);
    } else {
      this.cleanup();
    }
  }

  toggleMute() {
    if (!this.localStream || !this.callState) return;
    const nextMuted = !this.callState.muted;
    this.localStream.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    this.setCallState({ ...this.callState, muted: nextMuted });
  }

  toggleCamera() {
    if (!this.localStream || !this.callState) return;
    const nextCam = !this.callState.cameraEnabled;
    this.localStream.getVideoTracks().forEach((t) => {
      t.enabled = nextCam;
    });
    this.setCallState({ ...this.callState, cameraEnabled: nextCam });
  }

  sendP2pData(data: unknown): boolean {
    if (!this.dataChannel || this.dataChannel.readyState !== "open") {
      return false;
    }
    try {
      this.dataChannel.send(JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  async handleSignal(event: SocketEvent) {
    if (event.type === "rtc:call-claimed") {
      if (this.callState?.callId === event.callId && this.callState.status === "incoming") {
        this.cleanup();
      }
      return;
    }

    if (event.type === "rtc:call-accept") {
      const current = this.callState;
      if (!current || current.callId !== event.callId) return;
      this.clearRingTimer();
      this.targetSocketId = event.fromSocketId;
      this.setCallState({ ...current, status: "connecting" });
      await this.createOfferConnection(current);
      return;
    }

    if (event.type === "rtc:call-reject") {
      if (this.callState?.callId === event.callId) {
        this.cleanup(
          event.reason === "busy" ? "User is busy on another call" : "Call declined"
        );
      }
      return;
    }

    if (event.type === "rtc:call-hangup") {
      if (this.callState?.callId === event.callId) {
        this.cleanup();
      }
      return;
    }

    if (event.type === "rtc:error" && event.callId) {
      if (this.callState?.callId === event.callId) {
        this.cleanup(event.message);
      }
      return;
    }

    if (event.type === "rtc:offer" && event.purpose === "call") {
      const current = this.callState;
      if (!current || (event.callId && current.callId !== event.callId)) return;
      this.targetSocketId = event.fromSocketId || this.targetSocketId;
      await this.handleCalleeOffer(current, event.sdp as RTCSessionDescriptionInit);
      return;
    }

    if (event.type === "rtc:answer" && event.purpose === "call") {
      if (!this.pc || (event.callId && this.callState?.callId !== event.callId)) {
        return;
      }
      await this.pc.setRemoteDescription(
        new RTCSessionDescription(event.sdp as RTCSessionDescriptionInit)
      );
      this.remoteDescSet = true;
      await this.flushIceCandidates();
      return;
    }

    if (event.type === "rtc:ice" && event.purpose === "call") {
      if (event.callId && this.callState?.callId !== event.callId) return;
      const candidate = event.candidate as RTCIceCandidateInit;
      if (this.pc && this.remoteDescSet) {
        await this.pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      } else {
        this.pendingIce.push(candidate);
      }
    }
  }

  private async setupPeerConnection(call: ActiveCallState): Promise<RTCPeerConnection> {
    const iceServers = await getIceServers();
    const pc = new RTCPeerConnection({ iceServers });
    this.pc = pc;
    this.remoteDescSet = false;
    this.pendingIce = [];

    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => {
        pc.addTrack(track, this.localStream!);
      });
    }

    pc.ontrack = (ev) => {
      if (!this.remoteStream) {
        this.remoteStream = new MediaStream();
      }
      ev.streams[0]?.getTracks().forEach((track) => {
        if (!this.remoteStream!.getTracks().some((t) => t.id === track.id)) {
          this.remoteStream!.addTrack(track);
        }
      });
      if (ev.track && !this.remoteStream.getTracks().some((t) => t.id === ev.track.id)) {
        this.remoteStream.addTrack(ev.track);
      }
      this.emitStreams();
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate && this.callState?.callId === call.callId) {
        socketService.sendSignal({
          type: "rtc:ice",
          conversationId: call.conversationId,
          callId: call.callId,
          purpose: "call",
          targetSocketId: this.targetSocketId,
          candidate: ev.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (!this.callState || this.callState.callId !== call.callId) return;
      if (pc.connectionState === "connected") {
        this.setCallState({
          ...this.callState,
          status: "connected",
          startedAt: this.callState.startedAt ?? Date.now(),
        });
      } else if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        this.cleanup("Call connection lost");
      }
    };

    return pc;
  }

  private attachP2pDataChannel(dc: RTCDataChannel, call: ActiveCallState) {
    this.dataChannel = dc;
    dc.onopen = () => {
      if (this.callState?.callId === call.callId) {
        this.setCallState({ ...this.callState, p2pDataReady: true });
      }
    };
    dc.onclose = () => {
      if (this.callState?.callId === call.callId) {
        this.setCallState({ ...this.callState, p2pDataReady: false });
      }
    };
    dc.onmessage = (ev) => {
      let data: unknown = ev.data;
      if (typeof ev.data === "string") {
        try {
          data = JSON.parse(ev.data);
        } catch {
          // Keep string
        }
      }
      this.dataListeners.forEach((fn) => {
        try {
          fn({
            conversationId: call.conversationId,
            fromUserId: call.peerId,
            data,
          });
        } catch {
          // Isolate subscriber errors
        }
      });
    };
  }

  private async createOfferConnection(call: ActiveCallState) {
    const pc = await this.setupPeerConnection(call);
    const dc = pc.createDataChannel("p2p-data", { ordered: true });
    this.attachP2pDataChannel(dc, call);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socketService.sendSignal({
      type: "rtc:offer",
      conversationId: call.conversationId,
      callId: call.callId,
      purpose: "call",
      targetSocketId: this.targetSocketId,
      sdp: pc.localDescription?.toJSON() ?? offer,
    });
  }

  private async handleCalleeOffer(
    call: ActiveCallState,
    sdp: RTCSessionDescriptionInit
  ) {
    const pc = await this.setupPeerConnection(call);
    pc.ondatachannel = (ev) => {
      if (ev.channel.label === "p2p-data") {
        this.attachP2pDataChannel(ev.channel, call);
      }
    };

    await pc.setRemoteDescription(new RTCSessionDescription(sdp));
    this.remoteDescSet = true;
    await this.flushIceCandidates();

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socketService.sendSignal({
      type: "rtc:answer",
      conversationId: call.conversationId,
      callId: call.callId,
      purpose: "call",
      targetSocketId: this.targetSocketId,
      sdp: pc.localDescription?.toJSON() ?? answer,
    });
  }

  private async flushIceCandidates() {
    if (!this.pc) return;
    while (this.pendingIce.length > 0) {
      const c = this.pendingIce.shift()!;
      await this.pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
    }
  }

  private cleanup(errorMessage?: string) {
    this.clearRingTimer();
    try {
      this.dataChannel?.close();
    } catch {
      // Ignore
    }
    this.dataChannel = null;
    try {
      this.pc?.close();
    } catch {
      // Ignore
    }
    this.pc = null;
    this.remoteDescSet = false;
    this.pendingIce = [];
    this.targetSocketId = undefined;

    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    if (this.remoteStream) {
      this.remoteStream.getTracks().forEach((t) => t.stop());
      this.remoteStream = null;
    }
    this.emitStreams();

    if (errorMessage && this.callState) {
      const snapshot = {
        ...this.callState,
        status: "idle" as const,
        errorMessage,
      };
      this.setCallState(snapshot);
      setTimeout(() => {
        if (this.callState?.callId === snapshot.callId && this.callState.status === "idle") {
          this.setCallState(null);
        }
      }, 2500);
      return;
    }
    this.setCallState(null);
  }
}

export const webrtcCallManager = new WebRtcCallManager();
