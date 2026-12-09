// Kokoro TTS provider — original orchestration inspired by Awaaz's browser
// read-aloud approach, NOT a copy of Awaaz's code.
//
// Design choices:
//  - kokoro-js is loaded at RUNTIME from a CDN (ESM) rather than bundled, so the
//    build never pulls the native onnxruntime-node binary. In the browser only
//    the WASM/WebGPU onnxruntime-web runtime is used.
//  - The model is warmed up once and reused across all segments (cheap after the
//    first load) — this mirrors how Awaaz streams one chapter sequentially.
//  - Each generated segment is returned as mono Float32 PCM so the engine can
//    schedule it, synchronise highlighting, and export an audiobook uniformly.

import type { GenerateOptions, RawAudio, TTSProvider, VoiceOption } from "./types";
import { KOKORO_VOICES } from "./types";

// Default CDN. Override with VITE_KOKORO_REMOTE_URL if you self-host kokoro-js.
const DEFAULT_CDN = "https://esm.sh/kokoro-js@1.2.1";
// Default model on the Hugging Face Hub (permissively licensed). Override with
// VITE_KOKORO_MODEL to use a self-hosted / quantized variant.
const DEFAULT_MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";

interface KokoroModel {
  generate(
    text: string,
    opts: { voice: string; speed?: number; [k: string]: unknown },
  ): Promise<{ audio: Float32Array; samplerate: number }>;
}

interface KokoroModule {
  KokoroTTS: {
    from_pretrained(
      model_id: string,
      opts?: { dtype?: string; device?: string; [k: string]: unknown },
    ): Promise<KokoroModel>;
  };
  VOICES?: Record<string, string>;
}

let modulePromise: Promise<KokoroModule> | null = null;
let modelPromise: Promise<KokoroModel> | null = null;

async function loadModule(): Promise<KokoroModule> {
  if (!modulePromise) {
    const url = import.meta.env.VITE_KOKORO_REMOTE_URL || DEFAULT_CDN;
    modulePromise = import(/* @vite-ignore */ url) as Promise<KokoroModule>;
  }
  return modulePromise;
}

function pickDevice(): string {
  if (typeof navigator !== "undefined" && "gpu" in navigator) return "webgpu";
  return "wasm";
}

export class KokoroProvider implements TTSProvider {
  id = "kokoro" as const;
  label = "Kokoro (local WASM/WebGPU)";
  isLocal = true;
  needsWarmup = true;

  private model: KokoroModel | null = null;

  async warmup(): Promise<void> {
    await this.getModel();
  }

  private async getModel(): Promise<KokoroModel> {
    if (this.model) return this.model;
    if (!modelPromise) {
      const mod = await loadModule();
      const modelId = import.meta.env.VITE_KOKORO_MODEL || DEFAULT_MODEL;
      modelPromise = mod.KokoroTTS.from_pretrained(modelId, {
        dtype: "q8",
        device: pickDevice(),
      });
    }
    this.model = await modelPromise;
    return this.model;
  }

  async listVoices(): Promise<VoiceOption[]> {
    return KOKORO_VOICES;
  }

  async generate(text: string, opts: GenerateOptions): Promise<RawAudio> {
    const model = await this.getModel();
    const out = await model.generate(text, {
      voice: opts.voice,
      speed: opts.speed,
    });
    return { audio: out.audio, samplerate: out.samplerate };
  }
}
