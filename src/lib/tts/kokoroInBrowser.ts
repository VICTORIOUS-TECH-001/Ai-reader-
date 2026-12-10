// In-browser Kokoro TTS provider using kokoro-js (Transformers.js).
//
// Kokoro (onnx-community/Kokoro-82M-v1.0-ONNX) runs 100% locally in the
// browser via WebGPU where supported, falling back to WebAssembly.
// kokoro-js is loaded as a dependency; the model itself is downloaded on
// first use from the Hugging Face Hub and cached by Transformers.js for
// reuse. First download is roughly 90-330 MB depending on device and dtype;
// browser caching may reduce later loads but is not guaranteed.
//
// A Web Speech fallback keeps the Speak action reliable when the model is
// not loaded, fails to load, or the browser does not support the required
// runtime. The selection-menu Speak action uses Kokoro only when the model
// is already loaded (fast, interactive); the Read Aloud flow loads the model
// on demand and shows a preparing state while it downloads.
import type { SynthesizedChunk, TTSOptions, TTSProvider } from "./types";
import { KokoroTTS } from "kokoro-js";
import { RawAudio, ProgressCallback, ProgressInfo } from "@huggingface/transformers";

const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";

function supportedDevice(): "webgpu" | "wasm" {
  if (typeof navigator === "undefined") return "wasm";
  if ("gpu" in navigator) return "webgpu";
  return "wasm";
}

function dtypeForDevice(device: "webgpu" | "wasm"): "fp32" | "q8" {
  // Transformers.js / kokoro-js recommend fp32 for WebGPU and q8 for WASM.
  return device === "webgpu" ? "fp32" : "q8";
}

function defaultVoice(): string {
  return "af_heart";
}

function voiceEntries(tts: KokoroTTS): Array<[string, { name: string; language: string }]> {
  return Object.entries(tts.voices) as Array<
    [string, { name: string; language: string; gender: string; traits: string; targetQuality: string; overallGrade: string }]
  >;
}

export class KokoroTTSProvider implements TTSProvider {
  mode = "kokoro" as const;
  label = "Kokoro (in-browser) · WebGPU/WASM";
  canCaptureAudio = true;

  private tts: KokoroTTS | null = null;
  private voices: Array<{ id: string; name: string; language: string }> = [];
  private fallback: WebSpeechFallback;
  private loading = false;
  private loadError: string | null = null;

  constructor() {
    this.fallback = new WebSpeechFallback();
    // Seed default voices so the voice selector works before the model loads.
    this.voices = [
      { id: "af_heart", name: "Heart", language: "en" },
      { id: "af_bella", name: "Bella", language: "en" },
      { id: "am_adam", name: "Adam", language: "en" },
    ];
  }

  async listVoices(): Promise<Array<{ id: string; name: string; language: string }>> {
    if (this.tts) {
      const entries = voiceEntries(this.tts);
      const seen = new Set<string>();
      const result: Array<{ id: string; name: string; language: string }> = [];
      for (const [id, v] of entries) {
        if (seen.has(id)) continue;
        seen.add(id);
        result.push({ id, name: v.name, language: v.language });
      }
      // Merge with any browser voices the fallback already knows about so the
      // voice dropdown can also pick system voices when Kokoro is enabled.
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        const browserVoices = (window.speechSynthesis as SpeechSynthesis).getVoices();
        for (const bv of browserVoices) {
          if (!result.some((v) => v.id === bv.voiceURI)) {
            result.push({ id: bv.voiceURI, name: bv.name, language: bv.lang });
          }
        }
      }
      return result;
    }
    return this.voices;
  }

  get isKokoroAvailable(): boolean {
    return this.tts !== null;
  }

  private async load(): Promise<void> {
    if (this.tts) return;
    if (typeof window === "undefined") return;
    if (this.loading) return;
    if (this.loadError) return;

    this.loading = true;
    this.loadError = null;
    try {
      const device = supportedDevice();
      const dtype = dtypeForDevice(device);

      const loadOne = async (d: "webgpu" | "wasm", dt: "fp32" | "q8") => {
        return await KokoroTTS.from_pretrained(MODEL_ID, {
          dtype: dt,
          device: d,
          progress_callback: (progressInfo: ProgressInfo) => {
            // Download/progress updates are available here for a future
            // loading UI (progressInfo.status, progressInfo.loaded,
            // progressInfo.total when status === "progress").
            void progressInfo;
          },
        });
      };

      try {
        this.tts = await loadOne(device, dtype);
      } catch (primary) {
        // If the preferred device failed (e.g. WebGPU present but not usable),
        // fall back to the other runtime so a single disabled flag does not
        // disable Kokoro entirely.
        const fallbackDevice: "webgpu" | "wasm" = device === "webgpu" ? "wasm" : "webgpu";
        const fallbackDtype = dtypeForDevice(fallbackDevice);
        try {
          this.tts = await loadOne(fallbackDevice, fallbackDtype);
        } catch (fallbackError) {
          throw fallbackError;
        }
      }

      // Populate voices from the loaded model.
      const entries = voiceEntries(this.tts!);
      const seen = new Set<string>();
      this.voices = [];
      for (const [id, v] of entries) {
        if (seen.has(id)) continue;
        seen.add(id);
        this.voices.push({ id, name: v.name, language: v.language });
      }
    } catch (error) {
      this.loadError = error instanceof Error ? error.message : String(error);
      this.tts = null;
      throw error;
    } finally {
      this.loading = false;
    }
  }

  async speak(text: string, opts: TTSOptions): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed) return;

    if (typeof window === "undefined") {
      await this.fallback.speak(trimmed, opts);
      return;
    }

    try {
      await this.load();
      if (!this.tts) throw new Error(this.loadError ?? "Kokoro model could not be loaded");

      if (opts.signal?.aborted) throw new DOMException("Cancelled", "AbortError");

      const voiceId = opts.voiceId || defaultVoice();
      const resolvedVoice = this.tts && voiceId in this.tts.voices ? voiceId : defaultVoice();
      const audio = await this.tts.generate(trimmed, {
        voice: resolvedVoice as keyof typeof this.tts.voices,
        speed: opts.speed,
      });
      const raw = audio as RawAudio;
      this.playAudioBlob(raw.toBlob(), opts.speed);
    } catch (error) {
      console.warn("[KokoroTTSProvider] in-browser synthesis failed, falling back to browser speech:", error);
      await this.fallback.speak(trimmed, opts);
    }
  }

  async synthesize(text: string, opts: TTSOptions): Promise<SynthesizedChunk> {
    const trimmed = text.trim();
    if (!trimmed) throw new Error("No text to synthesize");

    if (typeof window === "undefined") {
      throw new Error("Kokoro is not available in this environment");
    }

    await this.load();
    if (!this.tts) {
      throw new Error(this.loadError ?? "Kokoro model could not be loaded");
    }

    if (opts.signal?.aborted) throw new DOMException("Cancelled", "AbortError");

    const voiceId = opts.voiceId || defaultVoice();
    const resolvedVoice = this.tts && voiceId in this.tts.voices ? voiceId : defaultVoice();
    const audio = await this.tts.generate(trimmed, {
      voice: resolvedVoice as keyof typeof this.tts.voices,
      speed: opts.speed,
    });
    const raw = audio as RawAudio;
    return {
      blob: raw.toBlob(),
      mimeType: "audio/wav",
      sampleRate: raw.sampling_rate,
      durationMs: (raw.audio.length / raw.sampling_rate) * 1000,
    };
  }

  cancel(): void {
    this.fallback.cancel();
    // kokoro-js / Transformers.js does not expose a cancellation API for an
    // in-flight model download or generation. The loading flag remains so a
    // subsequent call can retry loading only if the model is still absent.
  }

  private playAudioBlob(blob: Blob | ArrayBuffer | Float32Array | undefined, speed: number): boolean {
    if (!blob || typeof Audio === "undefined") return false;
    let target: Blob;
    if (blob instanceof Blob) {
      target = blob;
    } else if (blob instanceof ArrayBuffer) {
      target = new Blob([blob], { type: "audio/wav" });
    } else if (blob instanceof Float32Array) {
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
      audio.playbackRate = Math.max(0.5, Math.min(2, speed));
      audio.volume = 1;
      const promise = audio.play();
      if (promise instanceof Promise) {
        void promise.catch(() => URL.revokeObjectURL(url));
      }
      setTimeout(() => URL.revokeObjectURL(url), 8000);
      return true;
    } catch {
      return false;
    }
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

class WebSpeechFallback {
  private synth: SpeechSynthesis | undefined;

  constructor() {
    this.synth = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : undefined;
  }

  async speak(text: string, opts: TTSOptions): Promise<void> {
    if (!this.synth || typeof SpeechSynthesisUtterance === "undefined") {
      throw new Error("This browser does not support SpeechSynthesis");
    }
    const synth = this.synth;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices();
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
        synth?.cancel();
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
      synth.speak(utterance);
    });
  }

  cancel(): void {
    this.synth?.cancel();
  }
}
