"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  ShieldCheck,
  Video,
  VideoOff,
} from "lucide-react";
import { formatDurationMs } from "../services/voiceAudio";
import { webrtcCallManager } from "../services/webrtcCall";
import { useAppStore } from "../store/useAppStore";
import { InkAvatar, InkBadge, InkButton } from "./InkPrimitives";

export function CallOverlay() {
  const activeCall = useAppStore((s) => s.activeCall);
  const [streams, setStreams] = useState<{
    localStream: MediaStream | null;
    remoteStream: MediaStream | null;
  }>(() => webrtcCallManager.getStreams());
  const [elapsedMs, setElapsedMs] = useState(0);

  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    return webrtcCallManager.onStreams(setStreams);
  }, []);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = streams.remoteStream;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = streams.remoteStream;
    }
  }, [streams.remoteStream, activeCall?.status]);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = streams.localStream;
    }
  }, [streams.localStream, activeCall?.status]);

  useEffect(() => {
    if (!activeCall?.startedAt || activeCall.status !== "connected") {
      setElapsedMs(0);
      return;
    }
    const tick = () => setElapsedMs(Date.now() - activeCall.startedAt!);
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [activeCall?.startedAt, activeCall?.status]);

  if (!activeCall) return null;

  const isVideo = activeCall.mode === "video";
  const isIncoming = activeCall.status === "incoming";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div
        className="relative w-full max-w-2xl rounded-3xl ink-border ink-shadow-md overflow-hidden flex flex-col justify-between min-h-[420px]"
        style={{ background: "var(--grad-canvas)" }}
      >
        {/* Hidden audio sink ensures audio plays for both audio and video calls */}
        <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

        {isVideo && activeCall.status === "connected" ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="absolute inset-0 h-full w-full object-cover bg-black"
          />
        ) : null}

        {isVideo && streams.localStream ? (
          <div className="absolute top-4 right-4 z-20 h-28 w-20 sm:h-36 sm:w-28 rounded-2xl ink-border overflow-hidden bg-black ink-shadow-sm">
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="h-full w-full object-cover scale-x-[-1]"
            />
          </div>
        ) : null}

        <div className="relative z-10 p-6 flex items-center justify-between">
          <InkBadge tone={activeCall.p2pDataReady ? "success" : "primary"}>
            <ShieldCheck className="h-3 w-3" />
            {activeCall.p2pDataReady ? "P2P Encrypted" : "WebRTC DTLS-SRTP"}
          </InkBadge>
        </div>

        <div className="relative z-10 flex flex-col items-center justify-center gap-3 px-6 py-8 text-center">
          {!isVideo || activeCall.status !== "connected" ? (
            <InkAvatar
              name={activeCall.peerName}
              avatar={activeCall.peerAvatar}
              size="xl"
              online={activeCall.status === "connected"}
            />
          ) : null}
          <div
            className={
              isVideo && activeCall.status === "connected"
                ? "px-4 py-1.5 rounded-full bg-black/55 text-white"
                : ""
            }
          >
            <h2 className="font-display text-2xl font-extrabold">
              {activeCall.peerName}
            </h2>
            <p className="text-sm font-semibold opacity-80">
              {activeCall.errorMessage
                ? activeCall.errorMessage
                : activeCall.status === "incoming"
                ? `Incoming ${activeCall.mode} call...`
                : activeCall.status === "outgoing"
                ? "Ringing..."
                : activeCall.status === "connecting"
                ? "Establishing encrypted P2P link..."
                : activeCall.status === "connected"
                ? formatDurationMs(elapsedMs)
                : "Ended"}
            </p>
          </div>
        </div>

        <div className="relative z-10 p-6 flex items-center justify-center gap-4">
          {isIncoming ? (
            <>
              <InkButton
                variant="danger"
                size="lg"
                onClick={() => webrtcCallManager.rejectIncomingCall()}
              >
                <PhoneOff className="h-5 w-5" />
                Decline
              </InkButton>
              <InkButton
                variant="primary"
                size="lg"
                onClick={() => void webrtcCallManager.acceptIncomingCall()}
              >
                <Phone className="h-5 w-5" />
                Accept
              </InkButton>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => webrtcCallManager.toggleMute()}
                aria-label={activeCall.muted ? "Unmute" : "Mute"}
                className="h-12 w-12 rounded-full ink-border ink-shadow-sm flex items-center justify-center cursor-pointer"
                style={{
                  background: activeCall.muted
                    ? "var(--ink-error-container)"
                    : "var(--ink-surface-lowest)",
                }}
              >
                {activeCall.muted ? (
                  <MicOff className="h-5 w-5" />
                ) : (
                  <Mic className="h-5 w-5" />
                )}
              </button>

              {isVideo ? (
                <button
                  type="button"
                  onClick={() => webrtcCallManager.toggleCamera()}
                  aria-label="Toggle camera"
                  className="h-12 w-12 rounded-full ink-border ink-shadow-sm flex items-center justify-center cursor-pointer"
                  style={{
                    background: !activeCall.cameraEnabled
                      ? "var(--ink-error-container)"
                      : "var(--ink-surface-lowest)",
                  }}
                >
                  {activeCall.cameraEnabled ? (
                    <Video className="h-5 w-5" />
                  ) : (
                    <VideoOff className="h-5 w-5" />
                  )}
                </button>
              ) : null}

              <InkButton
                variant="danger"
                size="lg"
                onClick={() => webrtcCallManager.hangup()}
              >
                <PhoneOff className="h-5 w-5" />
                End Call
              </InkButton>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
