// Synchronized narration timing (OpenReader-style).
//
// True phoneme-level alignment requires model-internal durations that browser
// kokoro-js does not reliably expose. Instead we use segment-level generation:
// each narration chunk is turned into one audio buffer, and we align words to
// that buffer proportionally by character length. This yields robust, stable
// word-level highlighting and accurate subtitles without fragile heuristics.
//
// The plan is ordered and contiguous so that a later export concatenates audio
// and offsets in the correct sequence.

export interface WordTiming {
  word: string;
  startMs: number;
  endMs: number;
}

export interface SegmentAudio {
  index: number;
  text: string;
  words: string[];
  audio: Float32Array; // mono PCM, -1..1
  sampleRate: number;
  durationMs: number;
  wordTimings: WordTiming[]; // relative to segment start
}

/**
 * Distribute a segment's duration across its words by character length.
 * Punctuation-bearing words get a small extra slice so pauses feel natural.
 */
export function buildWordTimings(words: string[], durationMs: number): WordTiming[] {
  if (words.length === 0) return [];
  const weights = words.map((w) => {
    let weight = Math.max(1, w.length);
    if (/[.!?:;]$/.test(w)) weight += 3; // trailing punctuation => pause
    else if (/[,)]$/.test(w)) weight += 1.5;
    return weight;
  });
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const out: WordTiming[] = [];
  let cursor = 0;
  for (let i = 0; i < words.length; i++) {
    const dur = (weights[i] / total) * durationMs;
    out.push({ word: words[i], startMs: cursor, endMs: cursor + dur });
    cursor += dur;
  }
  // Normalise so the last word ends exactly at durationMs.
  const drift = durationMs - cursor;
  if (out.length && Math.abs(drift) > 0.5) {
    out[out.length - 1].endMs += drift;
  }
  return out;
}

/** Find the index of the word active at `elapsedMs` within a segment. */
export function activeWordIndex(timings: WordTiming[], elapsedMs: number): number {
  for (let i = 0; i < timings.length; i++) {
    if (elapsedMs >= timings[i].startMs && elapsedMs < timings[i].endMs) return i;
  }
  if (elapsedMs >= (timings[timings.length - 1]?.endMs ?? 0)) return timings.length - 1;
  return -1;
}
