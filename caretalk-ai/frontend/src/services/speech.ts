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

export interface SpeechProvider {
  isSTTSupported(): boolean;
  isTTSSupported(): boolean;
  startListening(onResult: (text: string, meta: { durationSec: number }) => void, onError: (message: string) => void): void;
  stopListening(): void;
  speak(text: string, opts?: { rate?: number; pitch?: number; voiceNameHint?: RegExp }): Promise<void>;
  cancelSpeech(): void;
}

// Many TTS voice packs (especially Windows SAPI ones bundled with Chrome/Edge)
// don't put the word "female" in the voice name at all — e.g. "Microsoft
// Zira", "Microsoft Hazel", "Microsoft Libby Online (Natural)". Matching
// against /female/i alone misses almost all of those and can silently fall
// back to a male-sounding voice instead. This list of known female voice
// names (Windows, macOS, and common Chrome/Edge online voices) is matched
// first, before the generic "female" substring check.
const KNOWN_FEMALE_VOICE_NAMES =
  /female|zira|hazel|susan|catherine|linda|heera|eva|samantha|victoria|karen|moira|tessa|allison|ava|fiona|aria|jenny|libby|sonia|salli|joanna|kimberly|kendra|ivy|amy|emma|olivia|google uk english female/i;

class WebSpeechProvider implements SpeechProvider {
  private recognition: SpeechRecognition | null = null;
  private startedAt = 0;
  private listening = false;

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

  speak(text: string, opts: { rate?: number; pitch?: number; voiceNameHint?: RegExp } = {}): Promise<void> {
    return new Promise((resolve) => {
      if (!this.isTTSSupported()) {
        resolve();
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices();
      const hint = opts.voiceNameHint;
      const chosen =
        (hint && voices.find((v) => hint.test(v.name) && /en/i.test(v.lang))) ||
        (hint && voices.find((v) => hint.test(v.name))) ||
        voices.find((v) => KNOWN_FEMALE_VOICE_NAMES.test(v.name) && /en/i.test(v.lang)) ||
        voices.find((v) => KNOWN_FEMALE_VOICE_NAMES.test(v.name)) ||
        voices.find((v) => /en/i.test(v.lang)) ||
        voices[0];
      if (chosen) utterance.voice = chosen;
      utterance.rate = opts.rate ?? 0.9;
      utterance.pitch = opts.pitch ?? 1.05;
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      window.speechSynthesis.speak(utterance);
    });
  }

  cancelSpeech(): void {
    if (this.isTTSSupported()) window.speechSynthesis.cancel();
  }
}

export const speechProvider: SpeechProvider = new WebSpeechProvider();
