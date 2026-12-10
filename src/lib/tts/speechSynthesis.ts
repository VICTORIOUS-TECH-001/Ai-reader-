import type { TTSOptions, TTSProvider, SynthesizedChunk } from "./types";

export class SpeechSynthesisProvider implements TTSProvider {
  mode = "browser" as const;
  label = "Browser speech";
  // Browser speech engines do not expose PCM. Export never fabricates silence.
  canCaptureAudio = false;

  async listVoices(): Promise<Array<{ id: string; name: string; language: string }>> {
    if (typeof speechSynthesis === "undefined") return [];
    const voices = speechSynthesis.getVoices();
    return voices.map((voice) => ({ id: voice.voiceURI, name: voice.name, language: voice.lang }));
  }

  async speak(text: string, opts: TTSOptions): Promise<void> {
    if (typeof speechSynthesis === "undefined" || typeof SpeechSynthesisUtterance === "undefined") {
      throw new Error("This browser does not support SpeechSynthesis");
    }
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = speechSynthesis.getVoices().find((candidate) => candidate.voiceURI === opts.voiceId);
    if (voice) utterance.voice = voice;
    utterance.rate = Math.max(0.5, Math.min(2, opts.speed));
    utterance.lang = voice?.lang || document.documentElement.lang || "en";
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        opts.signal?.removeEventListener("abort", onAbort);
        if (error) reject(error);
        else resolve();
      };
      const onAbort = () => {
        speechSynthesis.cancel();
        finish(new DOMException("Playback cancelled", "AbortError"));
      };
      utterance.onend = () => finish();
      utterance.onerror = (event) =>
        finish(event.error === "interrupted" || event.error === "canceled"
          ? new DOMException("Playback cancelled", "AbortError")
          : new Error(`Speech failed: ${event.error}`));
      utterance.onboundary = (event) => opts.onBoundary?.(event.charIndex);
      opts.signal?.addEventListener("abort", onAbort, { once: true });
      speechSynthesis.speak(utterance);
    });
  }

  async synthesize(): Promise<SynthesizedChunk> {
    throw new Error("Browser SpeechSynthesis cannot produce an audio file. Switch to a self-hosted TTS provider to export audio.");
  }

  cancel(): void {
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  }
}
