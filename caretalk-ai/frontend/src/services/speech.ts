/**
 * Speech provider abstraction.
 *
 * Text-to-speech tries a cloud voice first (POST /api/tts, backed by
 * ElevenLabs on the server — see app/api/tts.py; the API key never reaches
 * this frontend) for a much more natural, convincingly elderly voice, and
 * falls back automatically to the browser's built-in speechSynthesis when
 * the backend reports it isn't configured, or if the call fails for any
 * reason.
 *
 * Speech-to-text tries the browser's Web Speech API (SpeechRecognition)
 * first — free, no round trip to our backend, and it auto-detects when the
 * student stops talking. But that API itself depends on reaching Google's
 * recognition service over the network, separately from (and sometimes
 * blocked when) our own backend calls work fine — a VPN, firewall, or
 * privacy extension can block that one endpoint specifically. When it
 * reports a "network" error, or isn't supported in this browser at all, we
 * fall back to recording the mic ourselves (MediaRecorder) and sending the
 * clip to POST /api/stt, backed by Gemini's audio understanding — see
 * app/api/stt.py.
 *
 * Kept behind this interface so either side (STT or TTS) can be swapped for
 * a different provider later without touching any UI component — see
 * docs/architecture.md and docs/design-decisions.md.
 */

export interface SpeakOptions {
  rate?: number;
  pitch?: number;
  /** When set, this turn is spoken out-of-character (e.g. the trainer
   * safety message) and should never use Margaret's cloned cloud voice —
   * only the browser voice matching this name hint. */
  voiceNameHint?: RegExp;
}

export interface SpeechProvider {
  isSTTSupported(): boolean;
  isTTSSupported(): boolean;
  startListening(onResult: (text: string, meta: { durationSec: number }) => void, onError: (message: string) => void): void;
  stopListening(): void;
  speak(text: string, opts?: SpeakOptions): Promise<void>;
  cancelSpeech(): void;
}

// Many TTS voice packs (especially classic Windows SAPI ones bundled with
// Chrome/Edge) don't put the word "female" in the voice name at all — e.g.
// "Microsoft Zira", "Microsoft Hazel". This list of known female voice names
// (Windows, macOS, and common Chrome/Edge voices) is matched first, before
// the generic "female" substring check.
const KNOWN_FEMALE_VOICE_NAMES =
  /female|zira|hazel|susan|catherine|linda|heera|eva|samantha|victoria|karen|moira|tessa|allison|ava|fiona|aria|jenny|libby|sonia|salli|joanna|kimberly|kendra|ivy|amy|emma|olivia|google uk english female/i;

// Modern "Online"/"Natural" neural voices (Edge's "Microsoft Aria Online
// (Natural)", "Microsoft Libby Online (Natural)", etc.) sound dramatically
// more human than the classic offline SAPI voices — used only as the
// fallback path when the cloud voice (ElevenLabs) isn't configured.
const NATURAL_VOICE_NAMES = /online|natural|neural/i;

function pickBrowserVoice(voices: SpeechSynthesisVoice[], hint?: RegExp): SpeechSynthesisVoice | undefined {
  if (hint) {
    const hinted = voices.find((v) => hint.test(v.name) && /en/i.test(v.lang)) || voices.find((v) => hint.test(v.name));
    if (hinted) return hinted;
  }
  return (
    voices.find((v) => KNOWN_FEMALE_VOICE_NAMES.test(v.name) && NATURAL_VOICE_NAMES.test(v.name) && /en/i.test(v.lang)) ||
    voices.find((v) => KNOWN_FEMALE_VOICE_NAMES.test(v.name) && /en/i.test(v.lang)) ||
    voices.find((v) => KNOWN_FEMALE_VOICE_NAMES.test(v.name)) ||
    voices.find((v) => NATURAL_VOICE_NAMES.test(v.name) && /en/i.test(v.lang)) ||
    voices.find((v) => /en/i.test(v.lang)) ||
    voices[0]
  );
}

// Splitting on sentence boundaries and speaking each as its own utterance,
// with a short breath-like pause in between, reads as noticeably more
// natural than one long utterance on the browser fallback voices (the
// cloud voice handles its own prosody and is sent the full text at once).
function splitIntoSentences(text: string): string[] {
  const parts = text.match(/[^.!?]+[.!?]*/g) ?? [text];
  return parts.map((p) => p.trim()).filter(Boolean);
}

function jitter(base: number, amount: number): number {
  return base + (Math.random() * 2 - 1) * amount;
}

interface HealthInfo {
  ttsEnabled: boolean;
  sttEnabled: boolean;
}

class WebSpeechProvider implements SpeechProvider {
  private recognition: SpeechRecognition | null = null;
  private startedAt = 0;
  private listening = false;
  private activeSttMode: "native" | "cloud" | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private speakToken = 0;
  private currentAudio: HTMLAudioElement | null = null;
  private pendingCancel: (() => void) | null = null;
  private health: Promise<HealthInfo> | null = null;

  private getImpl(): typeof SpeechRecognition | null {
    return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
  }

  isSTTSupported(): boolean {
    return !!this.getImpl() || (typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia);
  }

  isTTSSupported(): boolean {
    return "speechSynthesis" in window;
  }

  private async getHealth(): Promise<HealthInfo> {
    if (!this.health) {
      this.health = fetch("/api/health")
        .then((r) => (r.ok ? r.json() : { ttsEnabled: false, sttEnabled: false }))
        .then((data) => ({ ttsEnabled: !!data.ttsEnabled, sttEnabled: !!data.sttEnabled }))
        .catch(() => ({ ttsEnabled: false, sttEnabled: false }));
    }
    return this.health;
  }

  startListening(
    onResult: (text: string, meta: { durationSec: number }) => void,
    onError: (message: string) => void
  ): void {
    if (this.listening || this.activeSttMode) return;
    const Impl = this.getImpl();

    if (!Impl) {
      this.getHealth().then((health) => {
        if (health.sttEnabled) {
          this.startCloudRecording(onResult, onError);
        } else {
          onError("Speech recognition is not supported in this browser. Use the text input instead.");
        }
      });
      return;
    }

    const recognition: SpeechRecognition = new (Impl as any)();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = "en-GB";

    recognition.onstart = () => {
      this.listening = true;
      this.activeSttMode = "native";
      this.startedAt = performance.now();
    };
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const text = event.results[0][0].transcript;
      const durationSec = (performance.now() - this.startedAt) / 1000;
      onResult(text, { durationSec });
    };
    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (event.error === "no-speech") {
        onError("No speech was detected. Try again, or type your message instead.");
      } else if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        onError(
          "Microphone access was blocked. Allow microphone permission in your browser, or use the text input. Note: the microphone requires a secure context (http://localhost or https), not a plain file:// page."
        );
      } else if (event.error === "network") {
        this.activeSttMode = null;
        this.getHealth().then((health) => {
          if (health.sttEnabled) {
            this.startCloudRecording(onResult, onError);
          } else {
            onError(
              "Couldn't reach the browser's speech recognition service (this uses the internet, not just this app). Check your connection, VPN, or ad-blocker/privacy extensions, then try the mic again — or use the text input instead."
            );
          }
        });
      } else {
        onError(`Speech recognition error: ${event.error}`);
      }
    };
    recognition.onend = () => {
      this.listening = false;
      if (this.activeSttMode === "native") this.activeSttMode = null;
    };

    this.recognition = recognition;
    try {
      recognition.start();
    } catch {
      /* ignore double-start */
    }
  }

  private async startCloudRecording(
    onResult: (text: string, meta: { durationSec: number }) => void,
    onError: (message: string) => void
  ): Promise<void> {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      onError("Couldn't access the microphone. Allow microphone permission in your browser, or use the text input instead.");
      return;
    }

    const mimeType =
      ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"].find(
        (t) => typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(t)
      ) || "";
    const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    const chunks: Blob[] = [];
    const startedAt = performance.now();

    this.mediaRecorder = recorder;
    this.activeSttMode = "cloud";

    // Unlike native SpeechRecognition, MediaRecorder never auto-stops when
    // the student finishes talking — without this, a student would talk,
    // then nothing would happen until they realized they had to click the
    // mic again, which looks exactly like "the mic isn't working." A
    // simple volume-based silence detector restores the same
    // talk-then-it-just-finishes behavior, with a hard cap as a safety net.
    let audioCtx: AudioContext | null = null;
    let rafId: number | null = null;
    let silenceTimer: number | null = null;
    const maxDurationTimer = window.setTimeout(() => {
      if (recorder.state !== "inactive") recorder.stop();
    }, 20000);

    try {
      audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const SPEECH_RMS_THRESHOLD = 8; // empirical, 0-255 scale — low enough to catch quieter speech onset
      const SILENCE_MS = 2200; // generous enough to survive a mid-sentence pause/breath without cutting speech off
      let hasSpoken = false;

      const poll = () => {
        analyser.getByteTimeDomainData(data);
        let sumSquares = 0;
        for (let i = 0; i < data.length; i++) {
          const v = data[i] - 128;
          sumSquares += v * v;
        }
        const rms = Math.sqrt(sumSquares / data.length);
        if (rms > SPEECH_RMS_THRESHOLD) {
          hasSpoken = true;
          if (silenceTimer !== null) {
            clearTimeout(silenceTimer);
            silenceTimer = null;
          }
        } else if (hasSpoken && silenceTimer === null) {
          silenceTimer = window.setTimeout(() => {
            if (recorder.state !== "inactive") recorder.stop();
          }, SILENCE_MS);
        }
        rafId = requestAnimationFrame(poll);
      };
      rafId = requestAnimationFrame(poll);
    } catch {
      // AudioContext/analyser unavailable in this browser — no auto-stop
      // on silence, but the max-duration timer above still applies.
    }

    recorder.ondataavailable = (e: BlobEvent) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (silenceTimer !== null) clearTimeout(silenceTimer);
      clearTimeout(maxDurationTimer);
      if (audioCtx) audioCtx.close().catch(() => {});
      stream.getTracks().forEach((t) => t.stop());
      if (this.mediaRecorder === recorder) this.mediaRecorder = null;
      if (this.activeSttMode === "cloud") this.activeSttMode = null;
      void this.finishCloudRecording(chunks, recorder.mimeType || mimeType || "audio/webm", startedAt, onResult, onError);
    };
    try {
      recorder.start();
    } catch {
      if (rafId !== null) cancelAnimationFrame(rafId);
      clearTimeout(maxDurationTimer);
      if (audioCtx) audioCtx.close().catch(() => {});
      stream.getTracks().forEach((t) => t.stop());
      this.mediaRecorder = null;
      this.activeSttMode = null;
      onError("Couldn't start microphone recording. Use the text input instead.");
    }
  }

  private async finishCloudRecording(
    chunks: Blob[],
    mimeType: string,
    startedAt: number,
    onResult: (text: string, meta: { durationSec: number }) => void,
    onError: (message: string) => void
  ): Promise<void> {
    const durationSec = (performance.now() - startedAt) / 1000;
    if (chunks.length === 0) {
      onError("No audio was captured. Try again, or type your message instead.");
      return;
    }
    const blob = new Blob(chunks, { type: mimeType });
    try {
      const form = new FormData();
      form.append("file", blob, "clip.webm");
      const res = await fetch("/api/stt", { method: "POST", body: form });
      if (!res.ok) throw new Error(`stt http ${res.status}`);
      const data = await res.json();
      const text = (data.text || "").trim();
      if (!text) {
        onError("Couldn't make out any speech in that recording. Try again, or type your message instead.");
        return;
      }
      onResult(text, { durationSec });
    } catch {
      onError("Cloud transcription failed. Try again, or type your message instead.");
    }
  }

  stopListening(): void {
    if (this.activeSttMode === "cloud" && this.mediaRecorder && this.mediaRecorder.state !== "inactive") {
      this.mediaRecorder.stop();
      return;
    }
    if (this.recognition && this.listening) this.recognition.stop();
  }

  private speakViaCloud(text: string, myToken: number): Promise<boolean> {
    return new Promise((resolve) => {
      fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      })
        .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(`tts http ${res.status}`))))
        .then((blob) => {
          if (myToken !== this.speakToken) {
            resolve(true); // superseded — treat as handled, don't fall back to browser voice
            return;
          }
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          this.currentAudio = audio;
          const finish = (handled: boolean) => {
            URL.revokeObjectURL(url);
            if (this.currentAudio === audio) this.currentAudio = null;
            this.pendingCancel = null;
            resolve(handled);
          };
          this.pendingCancel = () => finish(true);
          audio.onended = () => finish(true);
          audio.onerror = () => finish(false);
          audio.play().catch(() => finish(false));
        })
        .catch(() => resolve(false));
    });
  }

  async speak(text: string, opts: SpeakOptions = {}): Promise<void> {
    const myToken = ++this.speakToken;
    this.cancelCurrentPlayback();

    if (!opts.voiceNameHint && (await this.getHealth()).ttsEnabled) {
      if (myToken !== this.speakToken) return; // cancelled/superseded while checking
      const handled = await this.speakViaCloud(text, myToken);
      if (handled) return;
      if (myToken !== this.speakToken) return;
      // Cloud call failed for this turn — fall through to the browser voice below.
    }

    if (!this.isTTSSupported()) return;

    const voices = window.speechSynthesis.getVoices();
    const chosen = pickBrowserVoice(voices, opts.voiceNameHint);
    const baseRate = opts.rate ?? 0.92;
    const basePitch = opts.pitch ?? 1.04;
    const sentences = splitIntoSentences(text);

    for (let i = 0; i < sentences.length; i++) {
      if (myToken !== this.speakToken) return;
      await this.speakOne(sentences[i], chosen, jitter(baseRate, 0.04), jitter(basePitch, 0.03));
      if (myToken !== this.speakToken) return;
      if (i < sentences.length - 1) await new Promise((r) => setTimeout(r, 140));
    }
  }

  private speakOne(text: string, voice: SpeechSynthesisVoice | undefined, rate: number, pitch: number): Promise<void> {
    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      if (voice) utterance.voice = voice;
      utterance.rate = rate;
      utterance.pitch = pitch;
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      window.speechSynthesis.speak(utterance);
    });
  }

  private cancelCurrentPlayback(): void {
    if (this.currentAudio) this.currentAudio.pause();
    if (this.pendingCancel) {
      const cancel = this.pendingCancel;
      this.pendingCancel = null;
      cancel();
    }
    if (this.isTTSSupported()) window.speechSynthesis.cancel();
  }

  cancelSpeech(): void {
    this.speakToken++; // invalidate any in-flight speak()
    this.cancelCurrentPlayback();
  }
}

export const speechProvider: SpeechProvider = new WebSpeechProvider();
