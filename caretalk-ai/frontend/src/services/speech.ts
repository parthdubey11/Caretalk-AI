/**
 * Speech provider abstraction.
 *
 * The default implementation uses the browser's built-in Web Speech API
 * (SpeechRecognition for STT, speechSynthesis for TTS) because it is free,
 * needs no API key, and needs no backend audio pipeline. It is intentionally
 * behind this interface so a different provider (e.g. server-side Whisper
 * for STT, or Gemini/ElevenLabs TTS for a more natural voice) can be swapped
 * in later without touching any UI component — see docs/architecture.md.
 */

export interface SpeakOptions {
  rate?: number;
  pitch?: number;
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
// more human than the classic offline SAPI voices. Preferring these first
// (when available) is the single biggest lever for "sounding natural."
const NATURAL_VOICE_NAMES = /online|natural|neural/i;

function pickVoice(voices: SpeechSynthesisVoice[], hint?: RegExp): SpeechSynthesisVoice | undefined {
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
// natural than one long utterance — especially on the classic (non-Natural)
// voices, which otherwise tend to run on in a flat monotone.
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

  async speak(text: string, opts: SpeakOptions = {}): Promise<void> {
    if (!this.isTTSSupported()) return;
    window.speechSynthesis.cancel();

    const myToken = ++this.speakToken;
    const voices = window.speechSynthesis.getVoices();
    const chosen = pickVoice(voices, opts.voiceNameHint);
    const baseRate = opts.rate ?? 0.92;
    const basePitch = opts.pitch ?? 1.04;
    const sentences = splitIntoSentences(text);

    for (let i = 0; i < sentences.length; i++) {
      if (myToken !== this.speakToken) return; // superseded by a newer speak() / cancelSpeech()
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

  cancelSpeech(): void {
    this.speakToken++; // invalidate any in-flight multi-sentence speak()
    if (this.isTTSSupported()) window.speechSynthesis.cancel();
  }
}

export const speechProvider: SpeechProvider = new WebSpeechProvider();
