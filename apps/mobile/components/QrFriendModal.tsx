import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import jsQR from "jsqr";
import { FontFamilies, inkShadow, Radii, webNoOutline } from "../constants/theme";
import {
  buildFriendInviteLink,
  extractConnectUsernameFromQr,
} from "../services/links";
import { useAppStore, useThemeColors } from "../store/useAppStore";
import { InkButton } from "./InkButton";
import { InkModal } from "./InkModal";
import { ProfileQrMatrix } from "./ProfileQrMatrix";

interface QrFriendModalProps {
  visible: boolean;
  initialTab?: "scan" | "my-qr";
  initialHandle?: string;
  onClose: () => void;
  onOpenChat?: (conversationId: string) => void;
}

export function QrFriendModal({
  visible,
  initialTab = "scan",
  initialHandle = "",
  onClose,
  onOpenChat,
}: QrFriendModalProps) {
  const colors = useThemeColors();
  const profile = useAppStore((s) => s.profile);
  const discoverContacts = useAppStore((s) => s.discoverContacts);
  const sendConnectionRequestByUsername = useAppStore(
    (s) => s.sendConnectionRequestByUsername
  );
  const ensureConversationForContact = useAppStore(
    (s) => s.ensureConversationForContact
  );

  const [tab, setTab] = useState<"scan" | "my-qr">(initialTab);
  const [manualInput, setManualInput] = useState(initialHandle);
  const [copiedLink, setCopiedLink] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scannedResult, setScannedResult] = useState<{
    username: string;
    status: "sent" | "connected" | "queued" | "error";
    message: string;
    conversationId?: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const scanLockedRef = useRef(false);

  const myInviteUrl = useMemo(
    () => buildFriendInviteLink(profile.username),
    [profile.username]
  );

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    if (visible) {
      setTab(initialTab);
      setManualInput(initialHandle);
      setScannedResult(null);
      setCameraError(null);
      scanLockedRef.current = false;
    } else {
      stopCamera();
    }
  }, [visible, initialTab, initialHandle, stopCamera]);

  useEffect(() => {
    if (tab !== "scan") {
      stopCamera();
    }
  }, [tab, stopCamera]);

  useEffect(() => stopCamera, [stopCamera]);

  const handleConnectPayload = useCallback(
    async (rawText: string) => {
      const handle = extractConnectUsernameFromQr(rawText);
      if (!handle || handle.length < 3) {
        setScannedResult({
          username: "",
          status: "error",
          message: "Could not find a valid @username in this QR code.",
        });
        return;
      }

      if (handle === profile.username.toLowerCase()) {
        setScannedResult({
          username: handle,
          status: "error",
          message: "That's your own KRYPT friend QR code.",
        });
        return;
      }

      setBusy(true);
      setScannedResult(null);

      // Check if already connected in cached contacts
      const existing = discoverContacts.find(
        (c) => c.username.replace(/^@+/, "").toLowerCase() === handle
      );
      if (existing && (existing.connectionStatus === "connected" || existing.added)) {
        try {
          const convId = await ensureConversationForContact(existing);
          setBusy(false);
          setScannedResult({
            username: handle,
            status: "connected",
            message: `You are already connected with @${handle}.`,
            conversationId: convId,
          });
          return;
        } catch {
          // Fall through to connection endpoint
        }
      }

      const res = await sendConnectionRequestByUsername(handle);
      setBusy(false);
      if (!res.ok) {
        setScannedResult({
          username: handle,
          status: "error",
          message: res.error || `Could not connect with @${handle}.`,
        });
        return;
      }

      const convId =
        res.status === "connected" && existing
          ? await ensureConversationForContact(existing).catch(() => undefined)
          : undefined;

      setScannedResult({
        username: handle,
        status:
          res.status === "connected"
            ? "connected"
            : res.status === "queued"
            ? "queued"
            : "sent",
        message:
          res.status === "connected"
            ? `Connected with @${handle}!`
            : res.status === "queued"
            ? `Offline — request to @${handle} queued cleanly.`
            : `Friend request sent to @${handle}!`,
        conversationId: convId,
      });
      setManualInput("");
    },
    [
      profile.username,
      discoverContacts,
      ensureConversationForContact,
      sendConnectionRequestByUsername,
    ]
  );

  const startWebCameraScan = async () => {
    setCameraError(null);
    setScannedResult(null);
    scanLockedRef.current = false;

    if (
      Platform.OS !== "web" ||
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      setCameraError(
        "Live camera scanning is unavailable here. Use Scan QR Image or paste a QR link below."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setCameraActive(true);

      const attachAndScan = () => {
        const video = videoRef.current;
        if (!video) {
          rafRef.current = requestAnimationFrame(attachAndScan);
          return;
        }
        if (video.srcObject !== stream) {
          video.srcObject = stream;
          void video.play().catch(() => {});
        }
        if (
          video.readyState >= 2 &&
          video.videoWidth > 0 &&
          video.videoHeight > 0 &&
          !scanLockedRef.current
        ) {
          if (!canvasRef.current && typeof document !== "undefined") {
            canvasRef.current = document.createElement("canvas");
          }
          const canvas = canvasRef.current;
          if (canvas) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(imgData.data, imgData.width, imgData.height);
              if (code && code.data) {
                scanLockedRef.current = true;
                stopCamera();
                void handleConnectPayload(code.data);
                return;
              }
            }
          }
        }
        rafRef.current = requestAnimationFrame(attachAndScan);
      };

      rafRef.current = requestAnimationFrame(attachAndScan);
    } catch {
      setCameraError(
        "Camera permission denied or no camera detected. Try scanning a QR image or pasting the link."
      );
      stopCamera();
    }
  };

  const handlePickQrImage = async () => {
    setCameraError(null);
    setScannedResult(null);
    if (Platform.OS !== "web") {
      setCameraError(
        "QR image decoding from library is supported on Web. Paste the link or handle below."
      );
      return;
    }

    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 1,
      });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;

      const img = new window.Image();
      img.crossOrigin = "anonymous";
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Could not load selected image"));
        img.src = picked.assets[0].uri;
      });

      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx || canvas.width === 0 || canvas.height === 0) {
        setCameraError("Could not read selected image.");
        return;
      }
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imageData.data, imageData.width, imageData.height);
      if (!code || !code.data) {
        setCameraError("No readable QR code found in that image.");
        return;
      }
      await handleConnectPayload(code.data);
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : "Failed to scan QR image."
      );
    }
  };

  const handleCopyInvite = async () => {
    await Clipboard.setStringAsync(myInviteUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleShareInvite = async () => {
    try {
      if (
        Platform.OS === "web" &&
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function"
      ) {
        await navigator.share({
          title: `Connect with ${profile.name} on KRYPT`,
          text: `Scan my QR or open this link to add me (@${profile.username}) on KRYPT:`,
          url: myInviteUrl,
        });
        return;
      }
      await Share.share({
        message: `Add me on KRYPT (@${profile.username}): ${myInviteUrl}`,
      });
    } catch {
      await handleCopyInvite();
    }
  };

  return (
    <InkModal
      visible={visible}
      title="QR Friend Connect"
      badge="SCAN OR SHARE"
      onClose={onClose}
    >
      <View style={styles.tabRow}>
        <Pressable
          onPress={() => setTab("scan")}
          style={[
            styles.tabBtn,
            {
              backgroundColor:
                tab === "scan"
                  ? colors.primaryFixed
                  : colors.surfaceContainerLow,
            },
          ]}
        >
          <MaterialIcons
            name="qr-code-scanner"
            size={16}
            color={tab === "scan" ? colors.primary : colors.onSurfaceVariant}
          />
          <Text
            style={[
              styles.tabText,
              {
                color: tab === "scan" ? colors.primary : colors.onSurfaceVariant,
              },
            ]}
          >
            Scan QR
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setTab("my-qr")}
          style={[
            styles.tabBtn,
            {
              backgroundColor:
                tab === "my-qr"
                  ? colors.primaryFixed
                  : colors.surfaceContainerLow,
            },
          ]}
        >
          <MaterialIcons
            name="qr-code-2"
            size={16}
            color={tab === "my-qr" ? colors.primary : colors.onSurfaceVariant}
          />
          <Text
            style={[
              styles.tabText,
              {
                color:
                  tab === "my-qr" ? colors.primary : colors.onSurfaceVariant,
              },
            ]}
          >
            My QR Code
          </Text>
        </Pressable>
      </View>

      {tab === "my-qr" ? (
        <View style={styles.sectionStack}>
          <Text style={[styles.helperText, { color: colors.onSurfaceVariant }]}>
            Let friends scan this code with KRYPT or any phone camera to send you an encrypted friend request.
          </Text>
          <ProfileQrMatrix value={myInviteUrl} size={196} />
          <View style={styles.handlePillWrap}>
            <Text style={[styles.handleBadgeText, { color: colors.secondary }]}>
              @{profile.username}
            </Text>
          </View>
          <View
            style={[
              styles.linkBox,
              { backgroundColor: colors.surfaceContainerLow },
            ]}
          >
            <Text
              style={[styles.linkBoxText, { color: colors.onSurface }]}
              numberOfLines={1}
            >
              {myInviteUrl}
            </Text>
          </View>
          <View style={styles.actionRow}>
            <View style={{ flex: 1 }}>
              <InkButton
                label={copiedLink ? "Copied!" : "Copy Link"}
                variant="softPurple"
                size="md"
                onPress={() => void handleCopyInvite()}
                fullWidth
              />
            </View>
            <View style={{ flex: 1 }}>
              <InkButton
                label="Share"
                variant="primary"
                size="md"
                onPress={() => void handleShareInvite()}
                fullWidth
              />
            </View>
          </View>
        </View>
      ) : (
        <View style={styles.sectionStack}>
          {cameraActive && Platform.OS === "web" ? (
            <View
              style={[
                styles.cameraViewport,
                { borderColor: colors.primary },
              ]}
            >
              {React.createElement("video", {
                ref: (el: HTMLVideoElement | null) => {
                  videoRef.current = el;
                },
                playsInline: true,
                muted: true,
                style: {
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  borderRadius: 14,
                },
              })}
              <View pointerEvents="none" style={styles.reticleOverlay}>
                <View
                  style={[styles.reticleBox, { borderColor: colors.secondaryFixed }]}
                />
              </View>
            </View>
          ) : null}

          <View style={styles.actionRow}>
            <View style={{ flex: 1 }}>
              <InkButton
                label={cameraActive ? "Stop Camera" : "Scan with Camera"}
                variant={cameraActive ? "softPink" : "primary"}
                size="md"
                onPress={() => {
                  if (cameraActive) {
                    stopCamera();
                  } else {
                    void startWebCameraScan();
                  }
                }}
                fullWidth
              />
            </View>
            <View style={{ flex: 1 }}>
              <InkButton
                label="Scan QR Image"
                variant="softPurple"
                size="md"
                onPress={() => void handlePickQrImage()}
                fullWidth
              />
            </View>
          </View>

          {cameraError ? (
            <Text style={[styles.feedbackText, { color: colors.error }]}>
              {cameraError}
            </Text>
          ) : null}

          <View style={styles.dividerOrRow}>
            <View
              style={[
                styles.dividerLine,
                { backgroundColor: colors.outlineVariant + "60" },
              ]}
            />
            <Text
              style={[styles.dividerOrText, { color: colors.onSurfaceVariant }]}
            >
              OR PASTE HANDLE / QR LINK
            </Text>
            <View
              style={[
                styles.dividerLine,
                { backgroundColor: colors.outlineVariant + "60" },
              ]}
            />
          </View>

          <TextInput
            value={manualInput}
            onChangeText={(val) => {
              setManualInput(val);
              setScannedResult(null);
            }}
            placeholder="@username or invite QR link"
            placeholderTextColor={colors.outline}
            autoCapitalize="none"
            autoCorrect={false}
            style={[
              styles.input,
              {
                backgroundColor: colors.surfaceContainerLow,
                color: colors.onSurface,
              },
              inkShadow("sm", colors.ink),
            ]}
          />

          <InkButton
            label={busy ? "Connecting..." : "Add Friend"}
            variant="secondary"
            size="md"
            disabled={busy || !manualInput.trim()}
            onPress={() => void handleConnectPayload(manualInput)}
            fullWidth
          />

          {busy ? <ActivityIndicator size="small" color={colors.primary} /> : null}

          {scannedResult ? (
            <View
              style={[
                styles.resultCard,
                {
                  backgroundColor:
                    scannedResult.status === "error"
                      ? colors.errorContainer
                      : colors.primaryFixed,
                },
              ]}
            >
              <Text
                style={[
                  styles.feedbackText,
                  {
                    color:
                      scannedResult.status === "error"
                        ? colors.onErrorContainer
                        : colors.onPrimaryFixed,
                  },
                ]}
              >
                {scannedResult.message}
              </Text>
              {scannedResult.conversationId && onOpenChat ? (
                <InkButton
                  label="Open Encrypted Chat"
                  variant="primary"
                  size="sm"
                  onPress={() => {
                    const cid = scannedResult.conversationId!;
                    onClose();
                    onOpenChat(cid);
                  }}
                  fullWidth
                />
              ) : null}
            </View>
          ) : null}
        </View>
      )}
    </InkModal>
  );
}

const styles = StyleSheet.create({
  tabRow: {
    flexDirection: "row",
    gap: 8,
  },
  tabBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: Radii.full,
  },
  tabText: {
    fontFamily: FontFamilies.heading,
    fontSize: 12,
  },
  sectionStack: {
    gap: 12,
  },
  helperText: {
    fontFamily: FontFamilies.body,
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
  },
  handlePillWrap: {
    alignItems: "center",
  },
  handleBadgeText: {
    fontFamily: FontFamilies.heading,
    fontSize: 15,
  },
  linkBox: {
    borderRadius: Radii.lg,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  linkBoxText: {
    fontFamily: FontFamilies.body,
    fontSize: 12,
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
  },
  cameraViewport: {
    height: 210,
    borderRadius: Radii.xl,
    borderWidth: 2,
    overflow: "hidden",
    backgroundColor: "#0F0F16",
    position: "relative",
  },
  reticleOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  reticleBox: {
    width: 132,
    height: 132,
    borderRadius: Radii.lg,
    borderWidth: 2.5,
  },
  dividerOrRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerOrText: {
    fontFamily: FontFamilies.heading,
    fontSize: 10,
    letterSpacing: 0.4,
  },
  input: {
    borderRadius: Radii.xl,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: FontFamilies.body,
    fontSize: 14,
    ...webNoOutline,
  },
  feedbackText: {
    fontFamily: FontFamilies.bodySemi,
    fontSize: 13,
    lineHeight: 18,
    textAlign: "center",
  },
  resultCard: {
    borderRadius: Radii.xl,
    padding: 12,
    gap: 10,
  },
});
