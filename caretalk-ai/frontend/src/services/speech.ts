/**
 * Speech provider abstraction.
 *
 * Text-to-speech tries a cloud voice first (POST /api/tts, backed by
 * ElevenLabs on the server — see app/api/tts.py; the API key never reaches
 * this frontend) for a much more natural, convincingly elderly voice, and
 * falls back automatically to the browser's built-in speechSynthesis when
 * the backend reports it isn't configured, or if the call fails for any
 * reason. Speech-to-text always uses the browser's Web Speech API
 * (SpeechRecognition) — there is no cloud STT path in this build.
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

class WebSpeechProvider implements SpeechProvider {
  private recognition: SpeechRecognition | null = null;
  private startedAt = 0;
  private listening = false;
  private speakToken = 0;
  private currentAudio: HTMLAudioElement | null = null;
  private pendingCancel: (() => void) | null = null;
  private cloudTtsAvailable: Promise<boolean> | null = null;

  private getImpl(): typeof SpeechRecognition | null {
    return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
  }

  isSTTSupported(): boolean {
    return !!this.getImpl();
  }

  isTTSSupported(): boolean {
    return "speechSynthesis" in window;
  }

  startListening(
    onResult: (text: string, meta: { durationSec: number }) => void,
    onError: (message: string) => void
  ): void {
    const Impl = this.getImpl();
    if (!Impl) {
      onError("Speech recognition is not supported in this browser. Use the text input instead.");
      return;
    }
    if (this.listening) return;

    const recognition: SpeechRecognition = new (Impl as any)();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = "en-GB";

    recognition.onstart = () => {
      this.listening = true;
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
      } else {
        onError(`Speech recognition error: ${event.error}`);
      }
    };
    recognition.onend = () => {
      this.listening = false;
    };

    this.recognition = recognition;
    try {
      recognition.start();
    } catch {
      /* ignore double-start */
    }
  }

  stopListening(): void {
    if (this.recognition && this.listening) this.recognition.stop();
  }

  private async checkCloudTtsAvailable(): Promise<boolean> {
    if (!this.cloudTtsAvailable) {
      this.cloudTtsAvailable = fetch("/api/health")
        .then((r) => (r.ok ? r.json() : { ttsEnabled: false }))
        .then((data) => !!data.ttsEnabled)
        .catch(() => false);
    }
    return this.cloudTtsAvailable;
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

    if (!opts.voiceNameHint && (await this.checkCloudTtsAvailable())) {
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
