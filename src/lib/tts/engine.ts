// NarrationEngine — the orchestration layer that turns narration chunks into
// playable, synchronised, exportable audio.
//
// It combines the Awaaz-style sequential browser TTS pipeline (generate one
// segment at a time, cache it, play it) with the OpenReader-style concerns
// (stable ordered segments, word-level sync data, and an exportable audiobook
// with subtitles + manifest).
//
// Playback of real PCM (Kokoro) uses the Web Audio API so we control exact
// timing for highlighting. The device SpeechSynthesis fallback uses the native
// speech queue and approximates timing from estimated per-word durations.

import type { NarrationChunk } from "@/lib/text/chunker";
import { textHash } from "@/lib/text/hash";
import type { SegmentAudio, WordTiming } from "@/lib/audio/sync";
import { activeWordIndex, buildWordTimings } from "@/lib/audio/sync";
import { buildExportBundle, type AudiobookMeta } from "@/lib/audio/export";
import { getBlob, putBlob } from "@/lib/db/localStore";
import type { GenerateOptions, TTSProvider } from "./types";

export type EngineState = "idle" | "preparing" | "playing" | "paused" | "ended";

export interface NarrationCallbacks {
  onState?: (s: EngineState) => void;
  onSegment?: (segIndex: number) => void;
  onWord?: (segIndex: number, wordIndex: number) => void;
  onProgress?: (elapsedMs: number, totalMs: number) => void;
  onEnded?: () => void;
  onError?: (err: Error) => void;
}

export interface PrepareOptions extends GenerateOptions {
  /** Persist generated audio to IndexedDB so a refresh can resume. */
  persist?: boolean;
  onChunk?: (done: number, total: number) => void;
}

export class NarrationEngine {
  private provider: TTSProvider | null = null;
  private segments: SegmentAudio[] = [];
  private segStartMs: number[] = [];
  private totalMs = 0;
  private state: EngineState = "idle";

  private ctx: AudioContext | null = null;
  private sources: AudioBufferSourceNode[] = [];
  private playStartCtxTime = 0;
  private playStartAccumMs = 0;
  private rafId = 0;

  // Native-speech fallback bookkeeping
  private nativeUtterances: SpeechSynthesisUtterance[] = [];
  private nativeBaseMs = 0;

  private callbacks: NarrationCallbacks = {};
  private opts: GenerateOptions = { voice: "af_heart", speed: 1 };
  private persist = false;

  setProvider(p: TTSProvider) {
    this.provider = p;
  }
  setCallbacks(cb: NarrationCallbacks) {
    this.callbacks = cb;
  }

  getState() {
    return this.state;
  }
  getSegments() {
    return this.segments;
  }
  getTotalMs() {
    return this.totalMs;
  }

  private setState(s: EngineState) {
    this.state = s;
    this.callbacks.onState?.(s);
  }

  private async getCtx(): Promise<AudioContext> {
    if (!this.ctx) this.ctx = new AudioContext();
    if (this.ctx.state === "suspended") await this.ctx.resume();
    return this.ctx;
  }

  private cacheKey(textHashValue: string) {
    return `audio:${this.opts.voice}:${this.opts.speed}:${textHashValue}`;
  }

  /** Generate (and optionally cache) audio for every chunk, in order. */
  async prepare(chunks: NarrationChunk[], opts: PrepareOptions): Promise<SegmentAudio[]> {
    if (!this.provider) throw new Error("No TTS provider set");
    this.opts = { voice: opts.voice, speed: opts.speed };
    this.persist = opts.persist ?? false;
    this.segments = [];
    this.setState("preparing");

    const out: SegmentAudio[] = [];
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const hash = await textHash(chunk.text);
      let seg = await this.loadCached(hash);
      if (!seg) {
        const raw = await this.provider.generate(chunk.text, {
          voice: this.opts.voice,
          speed: this.opts.speed,
        });
        const durationMs =
          (raw.audio.length / raw.samplerate) * 1000;
        const wordTimings: WordTiming[] = buildWordTimings(chunk.words, durationMs);
        seg = {
          index: chunk.index,
          text: chunk.text,
          words: chunk.words,
          audio: raw.audio,
          sampleRate: raw.samplerate,
          durationMs,
          wordTimings,
        };
        await this.saveCached(hash, seg);
      }
      out.push(seg);
      this.segments = [...out];
      opts.onChunk?.(i + 1, chunks.length);
    }

    this.recomputeTimeline();
    this.setState("idle");
    return out;
  }

  private recomputeTimeline() {
    this.segStartMs = [];
    let acc = 0;
    for (const s of this.segments) {
      this.segStartMs.push(acc);
      acc += s.durationMs;
    }
    this.totalMs = acc;
  }

  private async loadCached(hash: string): Promise<SegmentAudio | null> {
    if (!this.persist) return null;
    const key = this.cacheKey(hash);
    const blob = await getBlob(key);
    if (!blob) return null;
    const buf = new Float32Array(await blob.arrayBuffer());
    const idx = this.segments.length;
    // We lost the word timings on cache; recompute from stored words if present.
    const wordsKey = `${key}:words`;
    const wordsBlob = await getBlob(wordsKey);
    let words: string[] = [];
    if (wordsBlob) words = JSON.parse(await wordsBlob.text());
    const sampleRate = 24000;
    const durationMs = (buf.length / sampleRate) * 1000;
    return {
      index: idx,
      text: "",
      words,
      audio: buf,
      sampleRate,
      durationMs,
      wordTimings: buildWordTimings(words, durationMs),
    };
  }

  private async saveCached(hash: string, seg: SegmentAudio) {
    if (!this.persist) return;
    const key = this.cacheKey(hash);
    // Store raw Float32 as a binary blob (size-light vs JSON).
    await putBlob(key, new Blob([seg.audio.buffer as ArrayBuffer], { type: "application/octet-stream" }), "application/octet-stream");
    await putBlob(
      `${key}:words`,
      new Blob([JSON.stringify(seg.words)], { type: "application/json" }),
      "application/json",
    );
  }

  // ---- playback (PCM providers) ------------------------------------------
  async play() {
    if (this.provider?.id === "speech-synthesis") return this.playNative();
    if (this.segments.length === 0) return;
    const ctx = await this.getCtx();
    this.stopSources();

    let ctxTime = ctx.currentTime + 0.08;
    for (const seg of this.segments) {
      const buffer = ctx.createBuffer(1, seg.audio.length, seg.sampleRate);
      buffer.copyToChannel(seg.audio as Float32Array<ArrayBuffer>, 0);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.start(ctxTime);
      this.sources.push(src);
      ctxTime += seg.durationMs / 1000;
    }

    this.playStartCtxTime = ctx.currentTime;
    this.playStartAccumMs = 0;
    this.setState("playing");
    this.loop();
  }

  private loop = () => {
    if (this.state !== "playing") return;
    const ctx = this.ctx;
    if (!ctx) return;
    const elapsed = this.playStartAccumMs + (ctx.currentTime - this.playStartCtxTime) * 1000;
    this.emitProgress(elapsed);
    if (elapsed >= this.totalMs) {
      this.stopSources();
      this.setState("ended");
      this.callbacks.onEnded?.();
      return;
    }
    this.rafId = requestAnimationFrame(this.loop);
  };

  private emitProgress(elapsed: number) {
    this.callbacks.onProgress?.(elapsed, this.totalMs);
    // current segment
    let segIdx = 0;
    for (let i = 0; i < this.segStartMs.length; i++) {
      if (elapsed >= this.segStartMs[i]) segIdx = i;
    }
    this.callbacks.onSegment?.(segIdx);
    const local = elapsed - this.segStartMs[segIdx];
    const wIdx = activeWordIndex(this.segments[segIdx].wordTimings, local);
    if (wIdx >= 0) this.callbacks.onWord?.(segIdx, wIdx);
  }

  pause() {
    if (this.provider?.id === "speech-synthesis") return this.pauseNative();
    if (this.state !== "playing") return;
    const ctx = this.ctx;
    if (!ctx) return;
    // freeze elapsed
    this.playStartAccumMs += (ctx.currentTime - this.playStartCtxTime) * 1000;
    void ctx.suspend();
    cancelAnimationFrame(this.rafId);
    this.setState("paused");
  }

  resume() {
    if (this.provider?.id === "speech-synthesis") return this.playNative();
    if (this.state !== "paused") return;
    void this.getCtx().then((ctx) => {
      void ctx.resume();
      this.playStartCtxTime = ctx.currentTime;
      this.setState("playing");
      this.loop();
    });
  }

  stop() {
    if (this.provider?.id === "speech-synthesis") return this.stopNative();
    this.stopSources();
    cancelAnimationFrame(this.rafId);
    this.segments = [];
    this.segStartMs = [];
    this.totalMs = 0;
    this.setState("idle");
  }

  private stopSources() {
    for (const s of this.sources) {
      try {
        s.onended = null;
        s.stop();
      } catch {
        /* already stopped */
      }
    }
    this.sources = [];
  }

  // ---- playback (native SpeechSynthesis fallback) ------------------------
  private playNative() {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    this.nativeUtterances = [];
    let acc = 0;
    for (const seg of this.segments) {
      const u = new SpeechSynthesisUtterance(seg.text);
      u.rate = this.opts.speed;
      const voice = window.speechSynthesis.getVoices().find((v) => v.voiceURI === this.opts.voice);
      if (voice) u.voice = voice;
      this.nativeUtterances.push(u);
      acc += seg.durationMs;
    }
    this.nativeBaseMs = 0;
    this.setState("playing");
    const start = performance.now();
    const tick = () => {
      if (this.state !== "playing") return;
      const elapsed = performance.now() - start;
      this.emitProgress(elapsed);
      if (elapsed >= this.totalMs) {
        this.setState("ended");
        this.callbacks.onEnded?.();
        return;
      }
      this.rafId = requestAnimationFrame(tick);
    };
    for (const u of this.nativeUtterances) window.speechSynthesis.speak(u);
    tick();
  }
  private pauseNative() {
    if (typeof window === "undefined") return;
    window.speechSynthesis.pause();
    cancelAnimationFrame(this.rafId);
    this.setState("paused");
  }
  private stopNative() {
    if (typeof window === "undefined") return;
    window.speechSynthesis.cancel();
    cancelAnimationFrame(this.rafId);
    this.setState("idle");
  }

  // ---- export -----------------------------------------------------------
  async buildAudiobook(meta: AudiobookMeta): Promise<import("@/lib/audio/export").ExportBundle> {
    return buildExportBundle(this.segments, meta);
  }
}
