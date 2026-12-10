// Best-effort text/audio alignment for provider boundary events. It is only a
// visual aid: exact word timings are unavailable in Web Speech Synthesis.
import { splitWords } from "@/lib/text/tokenizer";

export interface WordTiming {
  word: string;
  start: number;
  end: number;
}

export function estimateWordTimings(text: string, durationMs: number, speed = 1): WordTiming[] {
  const words = splitWords(text);
  const scale = durationMs / Math.max(1, words.reduce((sum, word) => sum + Math.max(1, word.length), 0));
  let cursor = 0;
  return words.map((word) => {
    const length = Math.max(160, word.length * scale * 3.2) / speed;
    const timing = { word, start: cursor, end: cursor + length };
    cursor += length;
    return timing;
  });
}

export function wordAtTime(timings: WordTiming[], elapsedMs: number): number {
  return timings.findIndex((timing) => elapsedMs >= timing.start && elapsedMs < timing.end);
}
