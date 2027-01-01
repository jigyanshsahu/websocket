import {
  CallMode,
  Conversation,
  E2eeKeyEnvelope,
  Message,
  MessageReaction,
  PendingConnectionRequest,
  UserProfile,
} from "../types";
import { resolveWsUrl } from "./api";
import { COOKIE_KEYS, cookies } from "./cookies";
import { networkMonitor } from "./network";
import { offlineStorage } from "./offlineStorage";

export type SocketEvent =
  | { type: "connectionChange"; connected: boolean }
  | {
      type: "authenticated";
      user: UserProfile;
      socketId?: string;
      onlineUserIds: string[];
    }
  | { type: "message"; conversationId: string; message: Message }
  | { type: "message:edit"; conversationId: string; message: Message }
  | { type: "message:delete"; conversationId: string; message: Message }
  | {
      type: "message:reaction";
      conversationId: string;
      messageId: string;
      reactions: MessageReaction[];
    }
  | { type: "typing"; conversationId: string; userId: string; isTyping: boolean }
  | { type: "presence"; userId: string; online: boolean; lastSeen?: string }
  | {
      type: "readReceipt";
      conversationId: string;
      readerId: string;
      messageIds: string[];
    }
  | {
      type: "deliveryReceipt";
      conversationId: string;
      recipientId: string;
      messageIds: string[];
    }
  | {
      type: "connection:request";
      request: PendingConnectionRequest;
    }
  | {
      type: "connection:accepted";
      requestId: string;
      peerId: string;
      conversation?: unknown;
    }
  | {
      type: "connection:declined";
      requestId: string;
      peerId: string;
    }
  | {
      type: "connection:cancelled";
      requestId: string;
      peerId: string;
    }
  | {
      type: "group:updated";
      conversation: Conversation;
    }
  | {
      type: "group:removed";
      conversationId: string;
    }
  | {
      type: "group:sender-key";
      conversationId: string;
      senderUserId: string;
      senderSessionId: string;
      epoch: number;
      keyId: number;
    }
  | {
      type: "rtc:call-invite";
      conversationId: string;
      callId: string;
      mode: CallMode;
      fromUserId: string;
      fromSocketId?: string;
    }
  | {
      type: "rtc:call-accept";
      conversationId: string;
      callId: string;
      fromUserId: string;
      fromSocketId?: string;
    }
  | {
      type: "rtc:call-reject";
      conversationId: string;
      callId: string;
      reason?: string;
      fromUserId: string;
      fromSocketId?: string;
    }
  | {
      type: "rtc:call-hangup";
      conversationId: string;
      callId: string;
      fromUserId: string;
      fromSocketId?: string;
    }
  | {
      type: "rtc:call-claimed";
      conversationId: string;
      callId: string;
      acceptedBySocketId?: string;
    }
  | {
      type: "rtc:offer";
      conversationId: string;
      callId?: string;
      transferId?: string;
      purpose: "call" | "file";
      sdp: unknown;
      fromUserId: string;
      fromSocketId?: string;
    }
  | {
      type: "rtc:answer";
      conversationId: string;
      callId?: string;
      transferId?: string;
      purpose: "call" | "file";
      sdp: unknown;
      fromUserId: string;
      fromSocketId?: string;
    }
  | {
      type: "rtc:ice";
      conversationId: string;
      callId?: string;
      transferId?: string;
      purpose: "call" | "file";
      candidate: unknown;
      fromUserId: string;
      fromSocketId?: string;
    }
  | {
      type: "rtc:file-offer";
      conversationId: string;
      transferId: string;
      name: string;
      size: number;
      mimeType: string;
      fromUserId: string;
      fromSocketId?: string;
    }
  | {
      type: "rtc:file-accept";
      conversationId: string;
      transferId: string;
      fromUserId: string;
      fromSocketId?: string;
    }
  | {
      type: "rtc:file-reject";
      conversationId: string;
      transferId: string;
      fromUserId: string;
      fromSocketId?: string;
    }
  | {
      type: "rtc:file-cancel";
      conversationId: string;
      transferId: string;
      fromUserId: string;
      fromSocketId?: string;
    }
  | {
      type: "rtc:error";
      conversationId?: string;
      callId?: string;
      transferId?: string;
      message: string;
    }
  | {
      type: "error";
      message: string;
      conversationId?: string;
      clientMsgId?: string;
    }
  | {
      type: "authError";
      message: string;
    };

type SocketListener = (event: SocketEvent) => void;

class SocketService {
  private ws: WebSocket | null = null;
  private connected = false;
  private shouldReconnect = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private tokenOverride: string | null | undefined = undefined;
  private listeners = new Set<SocketListener>();

  constructor() {
    networkMonitor.subscribe((online) => {
      if (online && this.shouldReconnect && !this.isConnected()) {
        this.reconnectAttempts = 0;
        this.connect(this.tokenOverride);
      }
    });
  }

  private emit(event: SocketEvent) {
    this.listeners.forEach((listener) => {
      try {
        listener(event);
      } catch {
        // Isolate subscriber errors
      }
    });
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  connect(token?: string | null) {
    this.tokenOverride = token;
    this.shouldReconnect = true;
    this.clearReconnectTimer();

    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    if (!networkMonitor.isOnline()) {
      return;
    }

    const activeToken =
      this.tokenOverride ??
      cookies.get(COOKIE_KEYS.authToken) ??
      offlineStorage.getAuthToken();
    const url = resolveWsUrl();

    try {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.connected = true;
        this.reconnectAttempts = 0;
        networkMonitor.setOnline(true);
        if (activeToken) {
          this.sendJson({ type: "auth", token: activeToken });
        }
        this.emit({ type: "connectionChange", connected: true });
      };

      socket.onmessage = (evt) => {
        if (this.ws !== socket) return;
        try {
          const data = JSON.parse(String(evt.data));
          if (data && typeof data.type === "string") {
            this.emit(data as SocketEvent);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onerror = () => {
        // Close handler manages state and reconnect
      };

      socket.onclose = (closeEvt) => {
        if (this.ws !== socket) return;
        this.ws = null;
        if (this.connected) {
          this.connected = false;
          this.emit({ type: "connectionChange", connected: false });
        }
        if (closeEvt?.code === 4001) {
          this.shouldReconnect = false;
          this.reconnectAttempts = 0;
          this.clearReconnectTimer();
          this.emit({
            type: "authError",
            message: closeEvt.reason || "Session expired or revoked",
          });
          return;
        }
        if (this.shouldReconnect) {
          const delay = Math.min(1000 * 2 ** this.reconnectAttempts, 10000);
          this.reconnectAttempts += 1;
          this.clearReconnectTimer();
          this.reconnectTimer = setTimeout(() => {
            if (this.shouldReconnect) {
              this.connect(this.tokenOverride);
            }
          }, delay);
        }
      };
    } catch {
      this.connected = false;
    }
  }

  disconnect() {
    this.shouldReconnect = false;
    this.reconnectAttempts = 0;
    this.clearReconnectTimer();
    if (this.ws) {
      const existing = this.ws;
      this.ws = null;
      try {
        existing.close();
      } catch {
        // Ignore close errors
      }
    }
    if (this.connected) {
      this.connected = false;
      this.emit({ type: "connectionChange", connected: false });
    }
  }

  isConnected() {
    return (
      this.connected &&
      this.ws !== null &&
      this.ws.readyState === WebSocket.OPEN
    );
  }

  private sendJson(payload: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  sendMessage(
    conversationId: string,
    payload:
      | string
      | {
          text?: string;
          ciphertext?: string;
          nonce?: string;
          senderDeviceId?: string;
          keyEnvelopes?: Record<string, E2eeKeyEnvelope>;
          senderKeyId?: number;
          senderChainIter?: number;
          senderSignature?: string;
          replyToId?: string;
          attachmentMeta?: { objectKey: string; sizeBytes: number };
          clientMsgId?: string;
        },
    clientMsgId?: string
  ): boolean {
    const body =
      typeof payload === "string"
        ? { text: payload, clientMsgId }
        : { ...payload, clientMsgId: payload.clientMsgId ?? clientMsgId };
    return this.sendJson({
      type: "sendMessage",
      conversationId,
      ...body,
    });
  }

  editMessage(
    conversationId: string,
    messageId: string,
    payload: {
      text?: string;
      ciphertext?: string;
      nonce?: string;
      senderDeviceId?: string;
      keyEnvelopes?: Record<string, E2eeKeyEnvelope>;
      senderKeyId?: number;
      senderChainIter?: number;
      senderSignature?: string;
    }
  ): boolean {
    return this.sendJson({
      type: "editMessage",
      conversationId,
      messageId,
      ...payload,
    });
  }

  deleteMessage(conversationId: string, messageId: string): boolean {
    return this.sendJson({
      type: "deleteMessage",
      conversationId,
      messageId,
    });
  }

  reactMessage(
    conversationId: string,
    messageId: string,
    emoji: string,
    action?: "add" | "remove"
  ): boolean {
    return this.sendJson({
      type: "reactMessage",
      conversationId,
      messageId,
      emoji,
      action,
    });
  }

  sendTyping(conversationId: string, isTyping: boolean) {
    this.sendJson({
      type: "typing",
      conversationId,
      isTyping,
    });
  }

  sendMarkRead(conversationId: string, sendReadReceipt: boolean): boolean {
    return this.sendJson({
      type: "markRead",
      conversationId,
      sendReadReceipt,
    });
  }

  sendSignal(payload: Record<string, unknown>): boolean {
    return this.sendJson(payload);
  }

  sendAppState(visible: boolean): boolean {
    return this.sendJson({ type: "appState", visible });
  }

  onEvent(listener: SocketListener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const socketService = new SocketService();
