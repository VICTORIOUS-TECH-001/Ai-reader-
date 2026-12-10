// Kokoro-ready server adapter. No model is bundled or downloaded automatically;
// the endpoint is configured on the Worker and must return audio bytes.
import type { SynthesizedChunk, TTSOptions, TTSProvider } from "./types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "");

export class ServerTTSProvider implements TTSProvider {
  mode = "server" as const;
  label = "Self-hosted TTS (Kokoro-ready)";
  canCaptureAudio = true;

  async listVoices(): Promise<Array<{ id: string; name: string; language: string }>> {
    return [
      { id: "af_heart", name: "Heart (English)", language: "en-US" },
      { id: "af_bella", name: "Bella (English)", language: "en-US" },
      { id: "am_adam", name: "Adam (English)", language: "en-GB" },
    ];
  }

  async synthesize(text: string, opts: TTSOptions): Promise<SynthesizedChunk> {
    const response = await fetch(`${API_BASE}/tts/synthesize`, {
      method: "POST",
      credentials: "include",
      signal: opts.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, voice: opts.voiceId, speed: opts.speed, format: "wav" }),
    });
    if (response.status === 501) {
      throw new Error("Self-hosted TTS is not configured. Use Browser speech or configure TTS_ENDPOINT on the server.");
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`TTS request failed (${response.status}): ${detail.slice(0, 200)}`);
    }
    const blob = await response.blob();
    if (blob.size < 44) throw new Error("TTS provider returned an empty audio payload");
    const mimeType = blob.type || response.headers.get("Content-Type") || "audio/wav";
    const { sampleRate, durationMs } = await probeAudio(blob);
    return { blob, mimeType, sampleRate, durationMs };
  }

  async speak(): Promise<void> {
    throw new Error("Server TTS chunks are played from their cached audio blobs");
  }

  cancel(): void {
    // Fetch cancellation is handled through the job's AbortSignal.
  }
}

export async function probeAudio(blob: Blob): Promise<{ sampleRate: number; durationMs: number }> {
  const header = new DataView(await blob.slice(0, 44).arrayBuffer());
  if (blob.type.includes("wav") && header.byteLength >= 24) {
    const riff = String.fromCharCode(...new Uint8Array(header.buffer.slice(0, 4)));
    if (riff === "RIFF") {
      const sampleRate = header.getUint32(24, true);
      const bytesPerSecond = header.getUint32(28, true);
      const dataBytes = Math.max(0, blob.size - 44);
      return { sampleRate, durationMs: bytesPerSecond ? (dataBytes / bytesPerSecond) * 1000 : 0 };
    }
  }
  if (typeof AudioContext !== "undefined") {
    const ctx = new AudioContext();
    try {
      const buffer = await ctx.decodeAudioData(await blob.arrayBuffer());
      return { sampleRate: buffer.sampleRate, durationMs: buffer.duration * 1000 };
    } finally {
      await ctx.close();
    }
  }
  return { sampleRate: 0, durationMs: 0 };
}
