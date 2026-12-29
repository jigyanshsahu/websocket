import { Platform } from "react-native";
import {
  AudioModule,
  createAudioPlayer,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from "expo-audio";
import type { AudioPlayer } from "expo-audio";

export const MAX_VOICE_DURATION_MS = 5 * 60 * 1000; // 5 minutes
export const WAVEFORM_BAR_COUNT = 32;

export interface RecordedVoiceClip {
  bytes: Uint8Array;
  mimeType: string;
  fileName: string;
  durationMs: number;
  waveform: number[];
  localUri: string;
}

export interface VoicePlaybackStatus {
  playing: boolean;
  currentMs: number;
  durationMs: number;
  didFinish?: boolean;
}

export interface VoiceClipPlayer {
  play: () => void;
  pause: () => void;
  seekToMs: (ms: number) => void;
  setRate: (rate: number) => void;
  dispose: () => void;
}

const activePlayers = new Map<string, () => void>();

export function registerVoicePlayer(id: string, pauseFn: () => void): void {
  activePlayers.set(id, pauseFn);
}

export function unregisterVoicePlayer(id: string): void {
  activePlayers.delete(id);
}

export function notifyVoicePlaybackStarted(activeId: string): void {
  for (const [id, pauseFn] of activePlayers.entries()) {
    if (id !== activeId) {
      try {
        pauseFn();
      } catch {
        // Ignore stale player pause failures
      }
    }
  }
}

export function formatDurationMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function normalizeWaveformPeaks(
  samples: number[],
  barCount = WAVEFORM_BAR_COUNT
): number[] {
  if (!samples || samples.length === 0) {
    return Array.from({ length: barCount }, (_, i) =>
      Number((0.22 + ((i * 37) % 5) * 0.14).toFixed(2))
    );
  }

  const maxVal = Math.max(...samples, 0.05);
  const out: number[] = [];
  for (let i = 0; i < barCount; i += 1) {
    const start = Math.floor((i * samples.length) / barCount);
    const end = Math.max(
      start + 1,
      Math.floor(((i + 1) * samples.length) / barCount)
    );
    let peak = 0;
    for (let j = start; j < end && j < samples.length; j += 1) {
      if (samples[j] > peak) peak = samples[j];
    }
    const normalized = Math.min(1, Math.max(0.14, peak / maxVal));
    out.push(Number(normalized.toFixed(2)));
  }
  return out;
}

function selectWebAudioMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const mime of candidates) {
    if (
      typeof MediaRecorder.isTypeSupported === "function" &&
      MediaRecorder.isTypeSupported(mime)
    ) {
      return mime;
    }
  }
  return "";
}

function mimeToExt(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes("mp4") || lower.includes("m4a") || lower.includes("aac")) {
    return "m4a";
  }
  if (lower.includes("ogg")) return "ogg";
  return "webm";
}

export class VoiceRecorderSession {
  private mediaRecorder: MediaRecorder | null = null;
  private mediaStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private chunks: Blob[] = [];
  private nativeRecorder: InstanceType<typeof AudioModule.AudioRecorder> | null =
    null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private startedAtMs = 0;
  private samples: number[] = [];
  private mimeType = "audio/webm";
  private onLimitReached: (() => void) | null = null;

  async start(
    onTick: (info: { elapsedMs: number; liveBars: number[] }) => void,
    onAutoStop?: () => void
  ): Promise<void> {
    this.samples = [];
    this.chunks = [];
    this.onLimitReached = onAutoStop || null;

    if (Platform.OS === "web") {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function" ||
        typeof MediaRecorder === "undefined"
      ) {
        throw new Error("Microphone recording is not supported in this browser");
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.mediaStream = stream;

      const selectedMime = selectWebAudioMimeType();
      this.mimeType = selectedMime || "audio/webm";
      const recorder = selectedMime
        ? new MediaRecorder(stream, { mimeType: selectedMime })
        : new MediaRecorder(stream);
      this.mimeType = recorder.mimeType || this.mimeType;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          this.chunks.push(ev.data);
        }
      };

      const AudioCtxCtor =
        typeof window !== "undefined"
          ? window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext })
              .webkitAudioContext
          : undefined;
      if (AudioCtxCtor) {
        try {
          const ctx = new AudioCtxCtor();
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          this.audioCtx = ctx;
          this.analyser = analyser;
        } catch {
          // Proceed without live analyser if blocked
        }
      }

      this.startedAtMs = Date.now();
      recorder.start(150);
      this.mediaRecorder = recorder;

      const freqData = this.analyser
        ? new Uint8Array(this.analyser.frequencyBinCount)
        : null;

      this.timer = setInterval(() => {
        const elapsedMs = Date.now() - this.startedAtMs;
        let amplitude = 0.25;
        if (this.analyser && freqData) {
          this.analyser.getByteTimeDomainData(freqData);
          let sumSq = 0;
          for (let i = 0; i < freqData.length; i += 1) {
            const norm = (freqData[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / freqData.length);
          amplitude = Math.min(1, Math.max(0.14, rms * 3.8));
        }
        this.samples.push(amplitude);
        const liveBars = this.samples.slice(-24);
        onTick({ elapsedMs, liveBars });

        if (elapsedMs >= MAX_VOICE_DURATION_MS) {
          this.clearTimer();
          this.onLimitReached?.();
        }
      }, 80);
      return;
    }

    // Native iOS / Android via expo-audio
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      throw new Error("Microphone permission is required to record voice notes");
    }

    await setAudioModeAsync({
      allowsRecording: true,
      playsInSilentMode: true,
    });

    const recorder = new AudioModule.AudioRecorder({
      ...RecordingPresets.HIGH_QUALITY,
      isMeteringEnabled: true,
    });
    await recorder.prepareToRecordAsync({
      ...RecordingPresets.HIGH_QUALITY,
      isMeteringEnabled: true,
    });
    this.startedAtMs = Date.now();
    this.mimeType = "audio/mp4";
    recorder.record();
    this.nativeRecorder = recorder;

    this.timer = setInterval(() => {
      const status = recorder.getStatus();
      const elapsedMs =
        status.durationMillis > 0
          ? status.durationMillis
          : Date.now() - this.startedAtMs;
      const meteringDb =
        typeof status.metering === "number" ? status.metering : -42;
      const amplitude = Math.min(
        1,
        Math.max(0.14, (meteringDb + 60) / 60)
      );
      this.samples.push(amplitude);
      onTick({ elapsedMs, liveBars: this.samples.slice(-24) });

      if (elapsedMs >= MAX_VOICE_DURATION_MS) {
        this.clearTimer();
        this.onLimitReached?.();
      }
    }, 80);
  }

  private clearTimer() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private cleanupWebResources() {
    this.clearTimer();
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.analyser = null;
  }

  async stop(): Promise<RecordedVoiceClip | null> {
    this.clearTimer();
    const durationMs = Math.max(400, Date.now() - this.startedAtMs);

    if (Platform.OS === "web") {
      const recorder = this.mediaRecorder;
      this.mediaRecorder = null;
      if (!recorder) {
        this.cleanupWebResources();
        return null;
      }

      if (recorder.state !== "inactive") {
        await new Promise<void>((resolve) => {
          recorder.onstop = () => resolve();
          try {
            recorder.stop();
          } catch {
            resolve();
          }
        });
      }
      this.cleanupWebResources();

      const blob = new Blob(this.chunks, {
        type: this.mimeType || "audio/webm",
      });
      this.chunks = [];
      if (blob.size === 0) return null;

      const bytes = new Uint8Array(await blob.arrayBuffer());
      const cleanMime = (blob.type || this.mimeType || "audio/webm").split(";")[0];
      const ext = mimeToExt(cleanMime);
      const localUri = URL.createObjectURL(blob);

      return {
        bytes,
        mimeType: cleanMime,
        fileName: `voice-note-${Date.now()}.${ext}`,
        durationMs,
        waveform: normalizeWaveformPeaks(this.samples, WAVEFORM_BAR_COUNT),
        localUri,
      };
    }

    const recorder = this.nativeRecorder;
    this.nativeRecorder = null;
    if (!recorder) return null;

    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(
      () => {}
    );

    const uri = recorder.uri;
    if (!uri) return null;
    const res = await fetch(uri);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length === 0) return null;

    return {
      bytes,
      mimeType: "audio/mp4",
      fileName: `voice-note-${Date.now()}.m4a`,
      durationMs,
      waveform: normalizeWaveformPeaks(this.samples, WAVEFORM_BAR_COUNT),
      localUri: uri,
    };
  }

  async cancel(): Promise<void> {
    this.clearTimer();
    if (Platform.OS === "web") {
      const recorder = this.mediaRecorder;
      this.mediaRecorder = null;
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          // Ignore stop errors on cancel
        }
      }
      this.chunks = [];
      this.cleanupWebResources();
      return;
    }

    const recorder = this.nativeRecorder;
    this.nativeRecorder = null;
    if (recorder) {
      await recorder.stop().catch(() => {});
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => {});
    }
  }
}

export function createVoiceClipPlayer(
  sourceUri: string,
  onStatus: (status: VoicePlaybackStatus) => void
): VoiceClipPlayer {
  if (Platform.OS === "web" && typeof Audio !== "undefined") {
    const audio = new Audio(sourceUri);
    const emit = (didFinish = false) => {
      const dur =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? Math.round(audio.duration * 1000)
          : 0;
      onStatus({
        playing: !audio.paused && !audio.ended,
        currentMs: Math.round((audio.currentTime || 0) * 1000),
        durationMs: dur,
        didFinish,
      });
    };

    const onTime = () => emit(false);
    const onPlay = () => emit(false);
    const onPause = () => emit(false);
    const onLoaded = () => emit(false);
    const onEnded = () => {
      audio.currentTime = 0;
      emit(true);
    };

    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("ended", onEnded);

    return {
      play: () => {
        void audio.play().catch(() => {});
      },
      pause: () => {
        audio.pause();
      },
      seekToMs: (ms: number) => {
        if (Number.isFinite(ms) && ms >= 0) {
          audio.currentTime = ms / 1000;
          emit(false);
        }
      },
      setRate: (rate: number) => {
        audio.playbackRate = rate;
      },
      dispose: () => {
        audio.pause();
        audio.removeEventListener("timeupdate", onTime);
        audio.removeEventListener("play", onPlay);
        audio.removeEventListener("pause", onPause);
        audio.removeEventListener("loadedmetadata", onLoaded);
        audio.removeEventListener("ended", onEnded);
        audio.src = "";
      },
    };
  }

  // Native iOS / Android via expo-audio
  const player: AudioPlayer = createAudioPlayer(sourceUri, {
    updateInterval: 100,
  });
  const sub = player.addListener("playbackStatusUpdate", (status) => {
    onStatus({
      playing: status.playing,
      currentMs: Math.round((status.currentTime || 0) * 1000),
      durationMs: Math.round((status.duration || 0) * 1000),
      didFinish: status.didJustFinish,
    });
    if (status.didJustFinish) {
      void player.seekTo(0).catch(() => {});
    }
  });

  return {
    play: () => {
      void setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => {});
      player.play();
    },
    pause: () => player.pause(),
    seekToMs: (ms: number) => {
      void player.seekTo(Math.max(0, ms / 1000)).catch(() => {});
    },
    setRate: (rate: number) => {
      player.setPlaybackRate(rate);
    },
    dispose: () => {
      try {
        sub.remove();
      } catch {
        // Ignore
      }
      player.remove();
    },
  };
}
