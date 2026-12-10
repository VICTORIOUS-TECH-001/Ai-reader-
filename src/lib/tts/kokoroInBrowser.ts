// In-browser Kokoro TTS provider with browser-speech fallback.
//
// Kokoro (afaKora / onnx-community) is a small VITS-style model that can run
// via WebGPU shaders or WebAssembly. This provider does NOT bundle or download
// the model automatically. It detects an in-page Kokoro build at
// window.Kokoro (injected by the host page) and uses it when available;
// otherwise it falls back to the Web Speech API so the Speak action always has
// a working path in the browser.
//
// The fallback is intentional: the selection-menu Speak action must remain
// reliable, and shipping a large model on every cold start is not appropriate
// for this reader.
import type { SynthesizedChunk, TTSOptions, TTSProvider } from "./types";

type KokoroGenerate = (text: string, voiceId: string) => Promise<ArrayBuffer | Blob | Float32Array | undefined>;

interface KokoroLike {
  generateSpeech?: KokoroGenerate;
  listVoices?: () => Array<{ id: string; name: string }>;
  available?: boolean;
}

declare global {
  interface Window {
    Kokoro?: KokoroLike;
  }
}

function resolveKokoro(): KokoroLike {
  if (typeof window === "undefined") return {};
  return window.Kokoro ?? {};
}

function isKokoroUsable(kokoro: KokoroLike): boolean {
  if (kokoro.available === false) return false;
  if (!kokoro.generateSpeech) return false;
  return true;
}

function defaultVoice(voices: Array<{ id: string; name: string }>): string {
  return voices[0]?.id ?? "af_heart";
}

export class KokoroTTSProvider implements TTSProvider {
  mode = "kokoro" as const;
  label = "Kokoro (in-browser) · fallback to browser speech";
  canCaptureAudio = false;

  private kokoro: KokoroLike;
  private voices: Array<{ id: string; name: string; language: string }>;
  private fallback: WebSpeechFallback;

  constructor() {
    this.kokoro = resolveKokoro();
    const baseVoices = (this.kokoro.listVoices?.() ?? [
      { id: "af_heart", name: "Heart" },
      { id: "af_bella", name: "Bella" },
      { id: "am_adam", name: "Adam" },
    ]) as Array<{ id: string; name: string }>;
    this.voices = baseVoices.map((v) => ({ ...v, language: "en" }));
    this.fallback = new WebSpeechFallback();
  }

  async listVoices(): Promise<Array<{ id: string; name: string; language: string }>> {
    if (typeof speechSynthesis !== "undefined") {
      const browserVoices = speechSynthesis.getVoices();
      for (const browserVoice of browserVoices) {
        if (!this.voices.some((v) => v.id === browserVoice.voiceURI)) {
          this.voices.push({ id: browserVoice.voiceURI, name: browserVoice.name, language: browserVoice.lang });
        }
      }
    }
    return this.voices;
  }

  async speak(text: string, opts: TTSOptions): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed) return;

    if (isKokoroUsable(this.kokoro)) {
      try {
        const audio = await this.kokoro.generateSpeech!(trimmed, opts.voiceId || defaultVoice(this.voices));
        if (audio && this.playAudioBlob(audio, opts)) {
          return;
        }
      } catch (error) {
        console.warn("[KokoroTTSProvider] in-browser synthesis failed, falling back to browser speech:", error);
      }
    }

    await this.fallback.speak(trimmed, opts);
  }

  private async synthesizeWithKokoro(text: string, opts: TTSOptions): Promise<Blob | undefined> {
    const voice = opts.voiceId || defaultVoice(this.voices);
    const raw = await this.kokoro.generateSpeech!(text, voice);
    if (!raw) return undefined;

    if (raw instanceof Blob) return raw;
    if (raw instanceof ArrayBuffer) {
      const bytes = new Uint8Array(raw);
      if (bytes.length >= 44 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
        return new Blob([raw], { type: "audio/wav" });
      }
      const wav = encodeWav(new Int16Array([]));
      return new Blob([wav], { type: "audio/wav" });
    }
    if (raw instanceof Float32Array) {
      const pcm = new Int16Array(raw.length);
      for (let i = 0; i < raw.length; i++) {
        const sample = Math.max(-1, Math.min(1, raw[i]));
        pcm[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      }
      return new Blob([encodeWav(pcm)], { type: "audio/wav" });
    }
    return undefined;
  }

  private playAudioBlob(blob: Blob | ArrayBuffer | Float32Array | undefined, opts: TTSOptions): boolean {
    if (!blob || typeof Audio === "undefined") return false;
    let target: Blob;
    if (blob instanceof Blob) target = blob;
    else if (blob instanceof ArrayBuffer) target = new Blob([blob], { type: "audio/wav" });
    else if (blob instanceof Float32Array) {
      const pcm = new Int16Array(blob.length);
      for (let i = 0; i < blob.length; i++) {
        const sample = Math.max(-1, Math.min(1, blob[i]));
        pcm[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      }
      target = new Blob([encodeWav(pcm)], { type: "audio/wav" });
    } else {
      return false;
    }
    try {
      const url = URL.createObjectURL(target);
      const audio = new Audio(url);
      audio.playbackRate = Math.max(0.5, Math.min(2, opts.speed));
      audio.volume = 1;
      const promise = audio.play();
      if (promise instanceof Promise) {
        void promise.catch(() => URL.revokeObjectURL(url));
      }
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      return true;
    } catch {
      return false;
    }
  }

  async synthesize(text: string, opts: TTSOptions): Promise<SynthesizedChunk> {
    const trimmed = text.trim();
    if (!trimmed) throw new Error("No text to synthesize");

    if (isKokoroUsable(this.kokoro)) {
      try {
        const audio = await this.synthesizeWithKokoro(trimmed, opts);
        if (audio) {
          const { sampleRate, durationMs } = await probeAudio(audio);
          return { blob: audio, mimeType: "audio/wav", sampleRate, durationMs };
        }
      } catch (error) {
        console.warn("[KokoroTTSProvider] synthesis failed:", error);
      }
    }

    throw new Error("Kokoro in-browser synthesis is not available in this environment. Use browser speech to read aloud.");
  }

  cancel(): void {
    this.fallback.cancel();
  }

  get isKokoroAvailable(): boolean {
    return isKokoroUsable(this.kokoro);
  }
}

function encodeWav(samples: Int16Array): ArrayBuffer {
  const sampleRate = 24000;
  const byteRate = sampleRate * 2;
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const w = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  w(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  w(8, "WAVE");
  w(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  w(36, "data");
  view.setUint32(40, dataSize, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, samples[i], true);
  return buffer;
}

async function probeAudio(blob: Blob): Promise<{ sampleRate: number; durationMs: number }> {
  if (blob.type.includes("wav") && blob.size >= 44) {
    const header = new DataView(await blob.slice(0, 44).arrayBuffer());
    if (String.fromCharCode(...new Uint8Array(header.buffer.slice(0, 4))) === "RIFF") {
      const sampleRate = header.getUint32(24, true);
      const bytesPerSecond = header.getUint32(28, true);
      const dataBytes = Math.max(0, blob.size - 44);
      return { sampleRate, durationMs: bytesPerSecond ? (dataBytes / bytesPerSecond) * 1000 : 0 };
    }
  }
  if (typeof AudioContext !== "undefined") {
    try {
      const ctx = new AudioContext();
      const buffer = await ctx.decodeAudioData(await blob.arrayBuffer());
      const result = { sampleRate: buffer.sampleRate, durationMs: buffer.duration * 1000 };
      await ctx.close();
      return result;
    } catch {
      return { sampleRate: 0, durationMs: 0 };
    }
  }
  return { sampleRate: 0, durationMs: 0 };
}

class WebSpeechFallback {
  private synth: typeof window["speechSynthesis"] | undefined;

  constructor() {
    this.synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  }

  async speak(text: string, opts: TTSOptions): Promise<void> {
    if (!this.synth || typeof SpeechSynthesisUtterance === "undefined") {
      throw new Error("This browser does not support SpeechSynthesis");
    }
    this.synth!.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = this.synth!.getVoices();
    const matched = voices.find((voice) => voice.voiceURI === opts.voiceId);
    if (matched) utterance.voice = matched;
    utterance.rate = Math.max(0.5, Math.min(2, opts.speed));
    utterance.lang = utterance.voice?.lang || document.documentElement.lang || "en";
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
        this.synth?.cancel();
        finish(new DOMException("Playback cancelled", "AbortError"));
      };
      utterance.onend = () => finish();
      utterance.onerror = (event) =>
        finish(
          event.error === "interrupted" || event.error === "canceled"
            ? new DOMException("Playback cancelled", "AbortError")
            : new Error(`Speech failed: ${event.error}`),
        );
      opts.signal?.addEventListener("abort", onAbort, { once: true });
      this.synth?.speak(utterance);
    });
  }

  cancel(): void {
    this.synth?.cancel();
  }
}
