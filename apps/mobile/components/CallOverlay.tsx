import React, { createElement, useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { FontFamilies, inkShadow, Radii } from "../constants/theme";
import { webrtcCallManager } from "../services/webrtcCall";
import { useAppStore, useThemeColors } from "../store/useAppStore";
import { Avatar } from "./Avatar";

function WebMediaElement({
  stream,
  muted = false,
  kind,
  style,
}: {
  stream: MediaStream | null;
  muted?: boolean;
  kind: "video" | "audio";
  style?: Record<string, string | number>;
}) {
  const ref = useRef<HTMLMediaElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    if (stream && el.paused) {
      void el.play().catch(() => {});
    }
  }, [stream]);

  if (Platform.OS !== "web") return null;

  return createElement(kind, {
    ref,
    autoPlay: true,
    playsInline: true,
    muted,
    style,
  });
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function CallOverlay() {
  const colors = useThemeColors();
  const activeCall = useAppStore((s) => s.activeCall);
  const [streams, setStreams] = useState<{
    localStream: MediaStream | null;
    remoteStream: MediaStream | null;
  }>(() => webrtcCallManager.getStreams());
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    return webrtcCallManager.onStreams(setStreams);
  }, []);

  useEffect(() => {
    if (!activeCall || activeCall.status !== "connected" || !activeCall.startedAt) {
      setElapsedSec(0);
      return;
    }
    const update = () => {
      setElapsedSec(
        Math.max(0, Math.floor((Date.now() - activeCall.startedAt!) / 1000))
      );
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [activeCall?.callId, activeCall?.status, activeCall?.startedAt]);

  if (!activeCall) return null;

  const isIncoming = activeCall.status === "incoming";
  const isVideo = activeCall.mode === "video";
  const subtitle = activeCall.errorMessage
    ? activeCall.errorMessage
    : activeCall.status === "incoming"
    ? `Incoming ${activeCall.mode} call...`
    : activeCall.status === "outgoing"
    ? "Calling..."
    : activeCall.status === "connecting"
    ? "Connecting WebRTC..."
    : activeCall.status === "connected"
    ? formatDuration(elapsedSec)
    : "Call ended";

  return (
    <View style={styles.backdrop}>
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surfaceContainerLowest,
            borderColor: colors.ink,
          },
          inkShadow("md", colors.ink),
        ]}
      >
        <View style={styles.header}>
          <View style={styles.peerRow}>
            <Avatar
              uri={activeCall.peerAvatar}
              name={activeCall.peerName}
              size={48}
              inkBorder
            />
            <View style={styles.peerMeta}>
              <Text
                style={[styles.peerName, { color: colors.onSurface }]}
                numberOfLines={1}
              >
                {activeCall.peerName}
              </Text>
              <Text style={[styles.statusLine, { color: colors.primary }]}>
                {subtitle}
              </Text>
            </View>
          </View>

          {activeCall.p2pDataReady ? (
            <View
              style={[
                styles.p2pPill,
                { backgroundColor: colors.secondaryFixed },
              ]}
            >
              <Text
                style={[styles.p2pText, { color: colors.onSecondaryFixed }]}
              >
                P2P Data
              </Text>
            </View>
          ) : null}
        </View>

        {isVideo && Platform.OS === "web" && !isIncoming ? (
          <View
            style={[
              styles.videoStage,
              { backgroundColor: colors.inverseSurface },
            ]}
          >
            <WebMediaElement
              kind="video"
              stream={streams.remoteStream}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                borderRadius: 16,
              }}
            />
            {streams.localStream && activeCall.cameraEnabled ? (
              <View style={styles.localPip}>
                <WebMediaElement
                  kind="video"
                  stream={streams.localStream}
                  muted
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    borderRadius: 12,
                  }}
                />
              </View>
            ) : null}
          </View>
        ) : null}

        {!isVideo && Platform.OS === "web" ? (
          <WebMediaElement
            kind="audio"
            stream={streams.remoteStream}
            style={{ display: "none" }}
          />
        ) : null}

        <View style={styles.controlsRow}>
          {isIncoming ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Decline call"
                onPress={() => webrtcCallManager.rejectIncomingCall("declined")}
                style={[
                  styles.pillBtn,
                  { backgroundColor: colors.errorContainer },
                ]}
              >
                <MaterialIcons
                  name="call-end"
                  size={20}
                  color={colors.onErrorContainer}
                />
                <Text
                  style={[
                    styles.pillLabel,
                    { color: colors.onErrorContainer },
                  ]}
                >
                  Decline
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Accept call"
                onPress={() => void webrtcCallManager.acceptIncomingCall()}
                style={[
                  styles.pillBtn,
                  { backgroundColor: colors.secondaryContainer },
                ]}
              >
                <MaterialIcons
                  name={isVideo ? "videocam" : "call"}
                  size={20}
                  color={colors.onSecondaryContainer}
                />
                <Text
                  style={[
                    styles.pillLabel,
                    { color: colors.onSecondaryContainer },
                  ]}
                >
                  Accept
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={activeCall.muted ? "Unmute" : "Mute"}
                onPress={() => webrtcCallManager.toggleMute()}
                style={[
                  styles.circleBtn,
                  {
                    backgroundColor: activeCall.muted
                      ? colors.tertiaryFixed
                      : colors.surfaceContainer,
                  },
                ]}
              >
                <MaterialIcons
                  name={activeCall.muted ? "mic-off" : "mic"}
                  size={22}
                  color={
                    activeCall.muted ? colors.onTertiaryFixed : colors.onSurface
                  }
                />
              </Pressable>

              {isVideo ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    activeCall.cameraEnabled ? "Turn camera off" : "Turn camera on"
                  }
                  onPress={() => webrtcCallManager.toggleCamera()}
                  style={[
                    styles.circleBtn,
                    {
                      backgroundColor: !activeCall.cameraEnabled
                        ? colors.tertiaryFixed
                        : colors.surfaceContainer,
                    },
                  ]}
                >
                  <MaterialIcons
                    name={
                      activeCall.cameraEnabled ? "videocam" : "videocam-off"
                    }
                    size={22}
                    color={
                      !activeCall.cameraEnabled
                        ? colors.onTertiaryFixed
                        : colors.onSurface
                    }
                  />
                </Pressable>
              ) : null}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="End call"
                onPress={() => webrtcCallManager.hangup()}
                style={[
                  styles.circleBtn,
                  { backgroundColor: colors.error },
                ]}
              >
                <MaterialIcons
                  name="call-end"
                  size={22}
                  color={colors.onError}
                />
              </Pressable>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: "absolute",
    top: 16,
    left: 16,
    right: 16,
    zIndex: 999,
    alignItems: "center",
    pointerEvents: "box-none",
  },
  card: {
    width: "100%",
    maxWidth: 420,
    borderRadius: Radii.xxl,
    borderWidth: 2,
    padding: 16,
    gap: 14,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  peerRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minWidth: 0,
  },
  peerMeta: {
    flex: 1,
    minWidth: 0,
  },
  peerName: {
    fontFamily: FontFamilies.display,
    fontSize: 18,
  },
  statusLine: {
    fontFamily: FontFamilies.bodySemi,
    fontSize: 12,
  },
  p2pPill: {
    borderRadius: Radii.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  p2pText: {
    fontFamily: FontFamilies.heading,
    fontSize: 10,
  },
  videoStage: {
    width: "100%",
    height: 220,
    borderRadius: Radii.xl,
    overflow: "hidden",
    position: "relative",
  },
  localPip: {
    position: "absolute",
    right: 10,
    bottom: 10,
    width: 96,
    height: 128,
    borderRadius: Radii.lg,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "#ffffff",
  },
  controlsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
  },
  circleBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  pillBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: Radii.full,
  },
  pillLabel: {
    fontFamily: FontFamilies.heading,
    fontSize: 14,
  },
});
