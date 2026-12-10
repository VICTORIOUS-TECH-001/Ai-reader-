// Resumable, chunk-based narration jobs. Chunk audio, retry state and manifests
// are persisted in IndexedDB. Browser SpeechSynthesis playback works offline;
// server/Kokoro-ready providers produce cacheable PCM for WAV export.
import { fnv1a } from "@/lib/hash";
import { chunkDocument, chunkText } from "@/lib/text/chunker";
import {
  getAudiobook,
  getMeta,
  listAudioChunks,
  putAudioChunk,
  putAudiobook,
  setMeta,
} from "@/lib/db/localStore";
import { db, ownerId } from "@/lib/db/schema";
import { buildManifest } from "@/lib/audio/export";
import { getTTSProvider, isKokoroAvailable } from "./getProvider";
import type { TTSMode, TTSProvider } from "./types";
import type { AudioChunk, Audiobook, StoredDocument } from "@/types";

export interface PlayerSnapshot {
  jobId: string | null;
  title: string;
  mode: TTSMode;
  isPlaying: boolean;
  isPreparing: boolean;
  chunkIndex: number;
  totalChunks: number;
  completedChunks: number;
  rate: number;
  error: string | null;
  canExportAudio: boolean;
  progress: number;
}

type Listener = (snapshot: PlayerSnapshot) => void;

const DEFAULT_SNAPSHOT: PlayerSnapshot = {
  jobId: null,
  title: "",
  mode: "browser",
  isPlaying: false,
  isPreparing: false,
  chunkIndex: 0,
  totalChunks: 0,
  completedChunks: 0,
  rate: 1,
  error: null,
  canExportAudio: false,
  progress: 0,
};

function settingsHash(mode: TTSMode, voiceId: string, speed: number): string {
  return fnv1a(`${mode}:${voiceId}:${speed.toFixed(2)}`);
}

class AudioJobEngine {
  private snapshot: PlayerSnapshot = { ...DEFAULT_SNAPSHOT };
  private listeners = new Set<Listener>();
  private controller: AbortController | null = null;
  private audioElement: HTMLAudioElement | null = null;
  private provider: TTSProvider;
  private voiceId = "";
  private speed = 1;
  private preparing = false;
  private playToken = 0;

  constructor() {
    this.provider = getTTSProvider("browser");
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => this.listeners.delete(listener);
  }

  get(): PlayerSnapshot {
    return this.snapshot;
  }

  private patch(patch: Partial<PlayerSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener(this.snapshot);
    this.updateMediaSession();
  }

  private updateMediaSession(): void {
    if (!("mediaSession" in navigator) || !this.snapshot.jobId) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: this.snapshot.title,
      artist: "Fire Counsel AI Reader",
      album: "Read Aloud",
    });
    navigator.mediaSession.playbackState = this.snapshot.isPlaying ? "playing" : "paused";
    navigator.mediaSession.setActionHandler("play", () => void this.resume());
    navigator.mediaSession.setActionHandler("pause", () => this.pause());
    navigator.mediaSession.setActionHandler("nexttrack", () => void this.next());
    navigator.mediaSession.setActionHandler("previoustrack", () => void this.previous());
  }

  async createJob(
    doc: StoredDocument,
    options: { mode: TTSMode; voiceId: string; speed: number; sourceText?: string; page?: number },
  ): Promise<Audiobook> {
    this.stop();
    const mode = options.mode;
    const voiceId = options.voiceId || "default";
    const speed = options.speed || 1;
    const hash = settingsHash(mode, voiceId, speed);
    const source = options.sourceText || doc.fullText || doc.pageText?.join("\n\n") || "";
    if (!source.trim()) throw new Error("This document has no readable text to narrate");
    const pieces = options.sourceText
      ? chunkText(source)
      : chunkDocument(source, {
          pageText: doc.pageText?.length ? doc.pageText : undefined,
          chapters: (doc.chapters ?? [])
            .filter((chapter) => typeof (chapter as { text?: string }).text === "string")
            .map((chapter) => ({ title: chapter.title, text: (chapter as { text?: string }).text })),
        });
    const jobId = `audio_${fnv1a(`${doc.id}:${doc.hash}:${hash}:${source.slice(0, 100)}`)}`;
    const now = Date.now();
    const cached = await getAudiobook(jobId);
    if (cached) {
      const chunks = await listAudioChunks(jobId);
      this.configure(mode, voiceId, speed);
      const savedCursor = (await getMeta<number>(`audio:cursor:${jobId}`)) ?? 0;
      this.patch({
        jobId,
        title: doc.title,
        mode,
        isPlaying: false,
        isPreparing: false,
        chunkIndex: Math.max(0, Math.min(cached.totalChunks - 1, savedCursor)),
        totalChunks: cached.totalChunks,
        completedChunks: chunks.filter((chunk) => chunk.status === "complete").length,
        rate: speed,
        error: cached.error ?? null,
        canExportAudio: this.provider.canCaptureAudio,
        progress: cached.totalChunks ? (cached.completedChunks / cached.totalChunks) * 100 : 0,
      });
      return cached;
    }

    const job: Audiobook = {
      id: jobId,
      documentId: doc.id,
      title: doc.title,
      voiceId,
      language: (doc.metadata.language as string) || "en",
      status: mode === "browser" ? "ready" : "queued",
      totalDurationMs: 0,
      totalChunks: pieces.length,
      completedChunks: 0,
      mode,
      speed,
      createdAt: now,
      updatedAt: now,
    };
    await putAudiobook(job);
    const existing = await db.audioChunks.toArray();
    const cache = new Map(
      existing
        .filter((chunk) => chunk.status === "complete" && chunk.audioBlob)
        .map((chunk) => [`${chunk.settingsHash}:${chunk.textHash}`, chunk]),
    );
    for (const piece of pieces) {
      const textHash = fnv1a(piece.text);
      const reused = cache.get(`${hash}:${textHash}`);
      const chunk: AudioChunk = {
        id: `${jobId}_${piece.index}`,
        audiobookId: jobId,
        chunkIndex: piece.index,
        textHash,
        text: piece.text,
        voiceId,
        settingsHash: hash,
        audioBlob: reused?.audioBlob,
        mimeType: reused?.mimeType,
        sampleRate: reused?.sampleRate,
        durationMs: reused?.durationMs ?? Math.max(500, (piece.text.length / 14) * 1000 / speed),
        status: mode === "browser" || reused ? "complete" : "pending",
        retryCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      await putAudioChunk(chunk);
    }
    job.completedChunks = mode === "browser" ? pieces.length : await this.completedCount(jobId);
    if (mode === "server" && job.completedChunks === job.totalChunks) job.status = "ready";
    job.manifest = await buildManifest(job);
    await putAudiobook(job);
    await setMeta(`audio:cursor:${jobId}`, 0);
    this.configure(mode, voiceId, speed);
    this.patch({
      jobId,
      title: doc.title,
      mode,
      isPlaying: false,
      isPreparing: false,
      chunkIndex: 0,
      totalChunks: job.totalChunks,
      completedChunks: job.completedChunks,
      rate: speed,
      error: null,
      canExportAudio: this.provider.canCaptureAudio,
      progress: job.totalChunks ? (job.completedChunks / job.totalChunks) * 100 : 0,
    });
    return job;
  }

  private configure(mode: TTSMode, voiceId: string, speed: number): void {
    this.provider = getTTSProvider(mode);
    this.voiceId = voiceId;
    this.speed = speed;
  }

  async loadJob(jobId: string, fromIndex?: number): Promise<void> {
    const job = await getAudiobook(jobId);
    if (!job) throw new Error("Audio job not found");
    const chunks = await listAudioChunks(jobId);
    const mode: TTSMode = job.mode ?? (chunks.some((chunk) => chunk.audioBlob) ? "server" : "browser");
    this.configure(mode, job.voiceId, job.speed || this.snapshot.rate || 1);
    const savedCursor = (await getMeta<number>(`audio:cursor:${jobId}`)) ?? 0;
    this.patch({
      jobId,
      title: job.title,
      mode,
      isPlaying: false,
      chunkIndex: Math.max(0, Math.min(job.totalChunks - 1, fromIndex ?? savedCursor)),
      totalChunks: job.totalChunks,
      completedChunks: chunks.filter((chunk) => chunk.status === "complete").length,
      rate: job.speed || this.snapshot.rate || 1,
      error: job.error ?? null,
      canExportAudio: this.provider.canCaptureAudio,
      progress: job.totalChunks ? (chunks.filter((c) => c.status === "complete").length / job.totalChunks) * 100 : 0,
    });
  }

  private async completedCount(jobId: string): Promise<number> {
    return (await listAudioChunks(jobId)).filter((chunk) => chunk.status === "complete").length;
  }

  async prepare(jobId: string): Promise<void> {
    if (this.preparing) return;
    this.preparing = true;
    this.patch({ isPreparing: true, error: null });
    const controller = new AbortController();
    this.controller = controller;
    try {
      const job = await getAudiobook(jobId);
      if (!job) throw new Error("Audio job not found");
      const chunks = await listAudioChunks(jobId);
      for (const chunk of chunks) {
        if (controller.signal.aborted) break;
        if (chunk.status === "complete" && (chunk.audioBlob || !this.provider.canCaptureAudio)) continue;
        for (let attempt = chunk.retryCount; attempt < 3; attempt++) {
          try {
            const synthesized = await this.provider.synthesize(chunk.text, {
              voiceId: chunk.voiceId || this.voiceId,
              speed: this.speed,
              signal: controller.signal,
            });
            const updated: AudioChunk = {
              ...chunk,
              audioBlob: synthesized.blob,
              mimeType: synthesized.mimeType,
              sampleRate: synthesized.sampleRate,
              durationMs: synthesized.durationMs,
              status: "complete",
              retryCount: attempt,
              error: undefined,
              updatedAt: Date.now(),
            };
            await putAudioChunk(updated);
            break;
          } catch (error) {
            if (controller.signal.aborted) break;
            await putAudioChunk({
              ...chunk,
              retryCount: attempt + 1,
              status: attempt === 2 ? "error" : "pending",
              error: error instanceof Error ? error.message : String(error),
              updatedAt: Date.now(),
            });
            if (attempt === 2) throw error;
          }
        }
        const completed = await this.completedCount(jobId);
        this.patch({
          completedChunks: completed,
          progress: chunks.length ? (completed / chunks.length) * 100 : 0,
        });
      }
      const completed = await this.completedCount(jobId);
      const updatedJob = await getAudiobook(jobId);
      if (updatedJob) {
        updatedJob.completedChunks = completed;
        updatedJob.totalDurationMs = (await listAudioChunks(jobId)).reduce((sum, chunk) => sum + chunk.durationMs, 0);
        updatedJob.status = completed === updatedJob.totalChunks ? "ready" : completed ? "paused" : "error";
        updatedJob.manifest = await buildManifest(updatedJob);
        updatedJob.updatedAt = Date.now();
        await putAudiobook(updatedJob);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.patch({ error: message });
      const job = await getAudiobook(jobId);
      if (job) await putAudiobook({ ...job, status: "error", error: message, updatedAt: Date.now() });
    } finally {
      this.preparing = false;
      this.patch({ isPreparing: false });
      this.controller = null;
    }
  }

  async play(jobId: string, fromIndex?: number): Promise<void> {
    if (!this.snapshot.jobId || this.snapshot.jobId !== jobId) await this.loadJob(jobId, fromIndex);
    const job = await getAudiobook(jobId);
    if (!job) throw new Error("Audio job not found");
    this.configure(this.snapshot.mode, job.voiceId, this.snapshot.rate);
    if (this.provider.canCaptureAudio) {
      const pending = (await listAudioChunks(jobId)).some((chunk) => chunk.status !== "complete" || !chunk.audioBlob);
      if (pending) await this.prepare(jobId);
    }
    this.pause();
    const token = ++this.playToken;
    this.controller = new AbortController();
    const chunks = await listAudioChunks(jobId);
    let index = Math.max(0, Math.min(chunks.length - 1, fromIndex ?? this.snapshot.chunkIndex));
    this.patch({ isPlaying: true, error: null, chunkIndex: index });
    try {
      while (token === this.playToken && index < chunks.length) {
        const chunk = chunks[index];
        this.patch({ chunkIndex: index });
        void setMeta(`audio:cursor:${jobId}`, index);
        if (this.provider.canCaptureAudio) {
          if (!chunk.audioBlob) {
            if (chunk.status !== "complete") throw new Error(`Chunk ${index + 1} is not ready. Use Retry.`);
            throw new Error(`Chunk ${index + 1} has no cached audio.`);
          }
          await this.playBlob(chunk.audioBlob, token);
        } else {
          await this.provider.speak(chunk.text, {
            voiceId: chunk.voiceId || this.voiceId,
            speed: this.snapshot.rate,
            signal: this.controller?.signal,
          });
        }
        if (token !== this.playToken) break;
        index += 1;
      }
      if (token === this.playToken) {
        this.patch({ isPlaying: false, chunkIndex: Math.min(index, chunks.length - 1) });
        const finished = await getAudiobook(jobId);
        if (finished) await putAudiobook({ ...finished, status: "complete", updatedAt: Date.now() });
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (token === this.playToken) {
        this.patch({ isPlaying: false, error: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  private async playBlob(blob: Blob, token: number): Promise<void> {
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    this.audioElement = audio;
    audio.playbackRate = this.snapshot.rate;
    try {
      await new Promise<void>((resolve, reject) => {
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error("Audio playback failed"));
        void audio.play().catch(reject);
      });
    } finally {
      audio.pause();
      URL.revokeObjectURL(url);
      if (this.audioElement === audio) this.audioElement = null;
      if (token !== this.playToken) audio.currentTime = audio.duration || 0;
    }
  }

  async resume(): Promise<void> {
    if (!this.snapshot.jobId) return;
    if (this.audioElement) {
      await this.audioElement.play();
      this.patch({ isPlaying: true });
      return;
    }
    if (typeof speechSynthesis !== "undefined" && speechSynthesis.paused && !this.provider.canCaptureAudio) {
      speechSynthesis.resume();
      this.patch({ isPlaying: true });
      return;
    }
    await this.play(this.snapshot.jobId, this.snapshot.chunkIndex);
  }

  pause(): void {
    this.playToken += 1;
    this.audioElement?.pause();
    if (typeof speechSynthesis !== "undefined" && !this.provider.canCaptureAudio) speechSynthesis.pause();
    this.patch({ isPlaying: false });
  }

  stop(): void {
    this.playToken += 1;
    this.controller?.abort();
    this.audioElement?.pause();
    this.audioElement = null;
    this.provider.cancel();
    this.patch({ isPlaying: false, isPreparing: false });
  }

  close(): void {
    this.stop();
    this.patch({ ...DEFAULT_SNAPSHOT, rate: this.snapshot.rate });
  }

  async seek(index: number): Promise<void> {
    const jobId = this.snapshot.jobId;
    if (!jobId) return;
    const wasPlaying = this.snapshot.isPlaying;
    this.pause();
    this.provider.cancel();
    const nextIndex = Math.max(0, Math.min(this.snapshot.totalChunks - 1, index));
    this.patch({ chunkIndex: nextIndex });
    void setMeta(`audio:cursor:${jobId}`, nextIndex);
    if (wasPlaying) await this.play(jobId, nextIndex);
  }

  async next(): Promise<void> {
    await this.seek(this.snapshot.chunkIndex + 1);
  }

  async previous(): Promise<void> {
    await this.seek(this.snapshot.chunkIndex - 1);
  }

  setRate(rate: number): void {
    const value = Math.max(0.5, Math.min(2, rate));
    if (this.audioElement) this.audioElement.playbackRate = value;
    this.patch({ rate: value });
  }

  async retryFailed(jobId: string): Promise<void> {
    const chunks = await listAudioChunks(jobId);
    for (const chunk of chunks) {
      if (chunk.status === "error") {
        await putAudioChunk({ ...chunk, status: "pending", retryCount: 0, error: undefined, updatedAt: Date.now() });
      }
    }
    await this.prepare(jobId);
  }

  getOwner(): string {
    return ownerId();
  }

  /**
   * Speak a short text snippet using Kokoro (in-browser, WebGPU) when
   * available, falling back to the Web Speech API so the selection-menu
   * Speak action always has a working path in the browser.
   *
   * This is separate from the document-narration flow (`createJob`/`play`),
   * which is used by the "Read aloud" button for whole documents/chapters.
   */
  async speakText(text: string, opts: { voiceId?: string; speed?: number }): Promise<void> {
    const voiceId = opts.voiceId ?? this.voiceId ?? "";
    const speed = opts.speed ?? this.snapshot.rate ?? 1;
    this.stop();

    // Use Kokoro only when the model is already loaded (fast, interactive).
    // The first Read Aloud with Kokoro mode downloads and caches the model;
    // subsequent Speak actions reuse it. If the model is not loaded, fall back
    // to browser speech immediately so the selection-menu Speak stays responsive.
    if (typeof window !== "undefined" && isKokoroAvailable()) {
      try {
        const kokoroProvider = getTTSProvider("kokoro");
        await kokoroProvider.speak(text, { voiceId, speed, signal: undefined });
        this.patch({
          title: "Speak",
          mode: "kokoro",
          isPlaying: true,
          chunkIndex: 0,
          totalChunks: 1,
          completedChunks: 1,
          rate: speed,
          error: null,
          progress: 100,
          canExportAudio: kokoroProvider.canCaptureAudio,
        });
        return;
      } catch (error) {
        console.warn("[audioEngine] Kokoro speak failed, falling back to browser speech:", error);
      }
    }

    try {
      const provider = getTTSProvider("browser");
      await provider.speak(text, { voiceId, speed, signal: undefined });
      this.patch({
        title: "Speak",
        mode: "browser",
        isPlaying: true,
        chunkIndex: 0,
        totalChunks: 1,
        completedChunks: 1,
        rate: speed,
        error: null,
        progress: 100,
      });
    } catch (error) {
      this.patch({
        title: "Speak",
        mode: "browser",
        isPlaying: false,
        chunkIndex: 0,
        totalChunks: 1,
        completedChunks: 0,
        rate: speed,
        error: error instanceof Error ? error.message : String(error),
        progress: 0,
      });
      throw error;
    }
  }

  private playAudioBlob(blob: Blob | ArrayBuffer | Float32Array | undefined, speed: number): boolean {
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
      target = new Blob([encodeWavForPlayback(pcm)], { type: "audio/wav" });
    } else {
      return false;
    }
    try {
      const url = URL.createObjectURL(target);
      const audio = new Audio(url);
      audio.playbackRate = speed;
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
}

function encodeWavForPlayback(samples: Int16Array): ArrayBuffer {
  const sampleRate = 24000;
  const byteRate = sampleRate * 2;
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const w = (offset: number, str: string) => { for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i)); };
  w(0, "RIFF"); view.setUint32(4, 36 + dataSize, true); w(8, "WAVE"); w(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, byteRate, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); w(36, "data"); view.setUint32(40, dataSize, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, samples[i], true);
  return buffer;
}

export const audioEngine = new AudioJobEngine();
