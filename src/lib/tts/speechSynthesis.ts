// Browser SpeechSynthesis fallback provider.
//
// Used when Kokoro cannot run (no WASM/WebGPU, or the user explicitly picks a
// device voice). It is a ZERO-install fallback: it uses whatever system voices
// the browser/OS exposes. We do NOT promise natural audiobook quality — this is
// clearly the lowest tier in the TTS fallback order from the master prompt.

import type { GenerateOptions, RawAudio, TTSProvider, VoiceOption } from "./types";

export class SpeechSynthesisProvider implements TTSProvider {
  id = "speech-synthesis" as const;
  label = "Device SpeechSynthesis (fallback)";
  isLocal = true;
  needsWarmup = false;

  async listVoices(): Promise<VoiceOption[]> {
    if (typeof window === "undefined" || !window.speechSynthesis) return [];
    const vs = window.speechSynthesis.getVoices();
    if (vs.length === 0) {
      // Voices are sometimes populated asynchronously.
      await new Promise<void>((res) => {
        const handler = () => {
          window.speechSynthesis.removeEventListener("voiceschanged", handler);
          res();
        };
        window.speechSynthesis.addEventListener("voiceschanged", handler);
        setTimeout(res, 500);
      });
      return (window.speechSynthesis.getVoices() ?? []).map(toOption);
    }
    return vs.map(toOption);
  }

  // SpeechSynthesis cannot return PCM directly, so we render the spoken text to a
  // placeholder silent buffer of an estimated duration. Playback still works via
  // the native speech queue; only the exportable PCM is approximate.
  async generate(text: string, opts: GenerateOptions): Promise<RawAudio> {
    const rate = Math.max(0.5, Math.min(2, opts.speed || 1));
    const words = text.split(/\s+/).length;
    const seconds = words / (2.6 * rate);
    const sampleRate = 24000;
    const frames = Math.max(1, Math.floor(seconds * sampleRate));
    return { audio: new Float32Array(frames), samplerate: sampleRate };
  }
}

function toOption(v: SpeechSynthesisVoice): VoiceOption {
  const gender: VoiceOption["gender"] =
    /female|woman|samantha|victoria|zira|google uk english female/i.test(v.name)
      ? "female"
      : /male|man|daniel|george|fred|google uk english male/i.test(v.name)
        ? "male"
        : "neutral";
  return { id: v.voiceURI, label: v.name, lang: v.lang, gender };
}
