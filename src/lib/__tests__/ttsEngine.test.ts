import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { audioEngine } from "@/lib/tts/engine";
import { clearAllData, putDocument } from "@/lib/db/localStore";
import type { StoredDocument } from "@/types";

interface FakeUtterance {
  text: string;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onboundary: ((event: { charIndex: number }) => void) | null;
  voice: unknown;
  rate: number;
  lang: string;
}

let endedCount = 0;
let synthPaused = false;
let currentUtterance: FakeUtterance | null = null;
let finishTimer: ReturnType<typeof setTimeout> | null = null;

function finishCurrent(): void {
  if (synthPaused || !currentUtterance) return;
  const utterance = currentUtterance;
  currentUtterance = null;
  endedCount += 1;
  utterance.onend?.();
}

/** Each fake utterance "speaks" for this long so pause can land mid-chunk. */
const UTTERANCE_MS = 25;

function scheduleFinish(): void {
  if (finishTimer) clearTimeout(finishTimer);
  finishTimer = setTimeout(() => {
    finishTimer = null;
    finishCurrent();
  }, UTTERANCE_MS);
}

function installFakeSpeech(): void {
  endedCount = 0;
  synthPaused = false;
  currentUtterance = null;
  finishTimer = null;

  class FakeUtterance {
    onend: (() => void) | null = null;
    onerror: ((event: { error: string }) => void) | null = null;
    onboundary: ((event: { charIndex: number }) => void) | null = null;
    voice: unknown = null;
    rate = 1;
    lang = "";
    constructor(readonly text: string) {}
  }

  const synth = {
    get paused() {
      return synthPaused;
    },
    getVoices: () => [],
    cancel() {
      if (finishTimer) {
        clearTimeout(finishTimer);
        finishTimer = null;
      }
      const utterance = currentUtterance;
      currentUtterance = null;
      utterance?.onerror?.({ error: "canceled" });
    },
    pause() {
      synthPaused = true;
    },
    resume() {
      synthPaused = false;
      scheduleFinish();
    },
    speak(utterance: FakeUtterance) {
      currentUtterance = utterance;
      scheduleFinish();
    },
  };

  (globalThis as Record<string, unknown>).SpeechSynthesisUtterance = FakeUtterance;
  (globalThis as Record<string, unknown>).speechSynthesis = synth;
}

function uninstallFakeSpeech(): void {
  if (finishTimer) {
    clearTimeout(finishTimer);
    finishTimer = null;
  }
  delete (globalThis as Record<string, unknown>).SpeechSynthesisUtterance;
  delete (globalThis as Record<string, unknown>).speechSynthesis;
}

async function waitFor(predicate: () => boolean, timeoutMs = 5_000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("waitFor timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function makeDoc(): StoredDocument {
  const now = Date.now();
  const fullText = Array(14)
    .fill("The narration queue stores chunk hashes and retry counts for every job.")
    .join(" ");
  return {
    id: "doc_tts_engine",
    title: "TTS engine fixture",
    format: "txt",
    size: fullText.length,
    hash: "fixture-hash",
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now,
    metadata: {},
    status: "ready",
    sourceName: "fixture.txt",
    mimeType: "text/plain",
    progress: { percentage: 0, location: {}, updatedAt: now },
    fullText,
    pageText: [fullText],
    favorites: false,
    toRead: false,
    haveRead: false,
    authors: [],
    series: "",
    collectionIds: [],
  };
}

beforeEach(async () => {
  audioEngine.close();
  await clearAllData();
  installFakeSpeech();
});

afterEach(() => {
  audioEngine.close();
  uninstallFakeSpeech();
});

describe("audio job engine pause/resume", () => {
  it("keeps playing through pause and resume without losing position", async () => {
    const doc = makeDoc();
    await putDocument(doc);
    const job = await audioEngine.createJob(doc, { mode: "browser", voiceId: "", speed: 1 });
    expect(job.totalChunks).toBeGreaterThan(1);

    const playback = audioEngine.play(job.id);
    await waitFor(() => currentUtterance !== null && endedCount === 0);

    audioEngine.pause();
    expect(audioEngine.get().isPlaying).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 50));
    // Nothing may finish while paused.
    expect(endedCount).toBe(0);

    audioEngine.resume();
    // The regression this guards: resume() used to stop the loop after the
    // current chunk, so the second chunk never played.
    await waitFor(() => endedCount >= 2);
    await waitFor(() => endedCount >= job.totalChunks && !audioEngine.get().isPlaying);
    await playback;

    const snapshot = audioEngine.get();
    expect(snapshot.error).toBeNull();
    expect(snapshot.isPlaying).toBe(false);
    // Rewound for the next play.
    expect(snapshot.chunkIndex).toBe(0);
  }, 15_000);

  it("stops cleanly and does not finish remaining chunks", async () => {
    const doc = makeDoc();
    await putDocument(doc);
    const job = await audioEngine.createJob(doc, { mode: "browser", voiceId: "", speed: 1 });

    const playback = audioEngine.play(job.id);
    await waitFor(() => currentUtterance !== null);
    audioEngine.stop();
    await playback;

    expect(audioEngine.get().isPlaying).toBe(false);
    expect(audioEngine.get().jobId).toBe(job.id);
    expect(endedCount).toBeLessThan(job.totalChunks);
  }, 15_000);

  it("resumes from the seeked chunk after a seek while paused", async () => {
    const doc = makeDoc();
    await putDocument(doc);
    const job = await audioEngine.createJob(doc, { mode: "browser", voiceId: "", speed: 1 });
    expect(job.totalChunks).toBeGreaterThan(2);

    const playback = audioEngine.play(job.id);
    await waitFor(() => currentUtterance !== null && endedCount === 0);
    audioEngine.pause();
    await audioEngine.seek(2);
    expect(audioEngine.get().chunkIndex).toBe(2);
    audioEngine.resume();
    await waitFor(() => audioEngine.get().chunkIndex >= 2 && endedCount >= 1);

    audioEngine.stop();
    await playback;
  }, 15_000);
});
