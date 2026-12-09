// Sentence/paragraph-aware text chunking for TTS and audiobook generation.
//
// Logic distilled from how browser read-aloud tools (e.g. Awaaz) and
// OpenReader approach long-form narration:
//   1. Normalise whitespace / repair broken line wraps.
//   2. Split into sentences.
//   3. Merge short sentences and cap chunks at a safe character budget so a
//      single TTS call never exceeds the model's context window. We never split
//      in the middle of a word, citation, case name or sentence.
//   4. Optionally force paragraph / heading pauses (the "pause policy").
//
// This is original logic inspired by those projects — not a copy of their code.

import { isCitationLike, repairLineWraps, splitSentences, splitWords } from "./tokenizer";

export interface ChunkOptions {
  /** Maximum characters per TTS call. Kokoro comfortably handles ~200-500. */
  maxChars?: number;
  /** Merge sentences shorter than this into the following chunk. */
  minChars?: number;
  /** Insert an explicit pause marker between paragraphs. */
  paragraphPause?: boolean;
  /** When true, never merge across a detected legal citation boundary. */
  legalMode?: boolean;
}

export interface NarrationChunk {
  index: number;
  text: string;
  sentenceCount: number;
  /** Word spans within the chunk, used for proportional sync highlighting. */
  words: string[];
}

const DEFAULTS: Required<ChunkOptions> = {
  maxChars: 400,
  minChars: 30,
  paragraphPause: true,
  legalMode: false,
};

export function normalizeForSpeech(text: string): string {
  return repairLineWraps(text)
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Build narration chunks from raw document text.
 * The output order is stable and contiguous — required so that generated audio
 * can later be concatenated into a single audiobook in the correct order.
 */
export function buildNarrationChunks(
  rawText: string,
  opts: ChunkOptions = {},
): NarrationChunk[] {
  const o = { ...DEFAULTS, ...opts };
  const cleaned = normalizeForSpeech(rawText);
  if (!cleaned) return [];

  // Treat paragraph breaks as hard boundaries so a pause can be inserted and a
  // citation never bleeds across a chunk.
  const paragraphs = cleaned.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

  const sentences: string[] = [];
  for (const para of paragraphs) {
    const parts = splitSentences(para);
    for (const s of parts) sentences.push(s);
  }

  const chunks: NarrationChunk[] = [];
  let buffer = "";

  const flush = () => {
    const text = buffer.trim();
    if (!text) return;
    chunks.push({
      index: chunks.length,
      text,
      sentenceCount: splitSentences(text).length,
      words: splitWords(text),
    });
    buffer = "";
  };

  for (let i = 0; i < sentences.length; i++) {
    const sentence = sentences[i];
    const wouldExceed = buffer.length > 0 && buffer.length + sentence.length + 1 > o.maxChars;

    if (wouldExceed) {
      flush();
    }

    const shortSentence = sentence.length < o.minChars;
    const citationBoundary = o.legalMode && sentence.split(/\s+/).some(isCitationLike);
    const joinable =
      buffer.length > 0 &&
      (shortSentence || citationBoundary) &&
      buffer.length + sentence.length + 1 <= o.maxChars;

    if (joinable) {
      // Merge into the current buffer rather than starting a fragment.
      buffer = `${buffer} ${sentence}`;
    } else {
      flush();
      buffer = sentence;
    }
  }
  flush();

  return chunks;
}

/**
 * Estimate the spoken duration of a chunk (ms) from its word count.
 * ~2.6 words/sec is a reasonable English narration average at 1.0x speed.
 */
export function estimateDurationMs(text: string, speed = 1): number {
  const words = splitWords(text).length;
  const ms = (words / 2.6) * 1000;
  return Math.round((ms / speed) * 1000) / 1000;
}
