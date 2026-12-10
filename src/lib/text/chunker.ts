// Clause-aware chunking inspired by the playback architecture studied in Awaaz
// and OpenReader, implemented independently for this app.
import { splitSentences } from "./tokenizer";

export const DEFAULT_MAX_CHARS = 280;
export const DEFAULT_MIN_CHARS = 30;
export const FIRST_CHUNK_MAX = 100;

export interface SpeakChunk {
  id: string;
  index: number;
  text: string;
  page?: number;
  chapter?: string;
  paragraphIndex: number;
  offset: number;
  hash: string;
}

export function fnv1a(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function splitAtBoundary(text: string, maxChars: number): [string, string] {
  if (text.length <= maxChars) return [text, ""];
  const window = text.slice(0, maxChars);
  const candidates = [
    window.lastIndexOf("; "),
    window.lastIndexOf(", "),
    window.lastIndexOf(" — "),
    window.lastIndexOf(" – "),
    window.lastIndexOf(" "),
  ].filter((index) => index >= Math.floor(maxChars * 0.55));
  const at = candidates.length ? Math.max(...candidates) + 1 : maxChars;
  return [text.slice(0, at).trimEnd(), text.slice(at).trimStart()];
}

function segmentLongSentence(sentence: string, maxChars: number): string[] {
  const out: string[] = [];
  let rest = sentence.trim();
  while (rest.length > maxChars) {
    const [head, tail] = splitAtBoundary(rest, maxChars);
    if (!head || head === rest) break;
    out.push(head);
    rest = tail;
  }
  if (rest) out.push(rest);
  return out;
}

export function chunkText(
  source: string,
  options: {
    maxChars?: number;
    minChars?: number;
    firstChunkMax?: number;
    page?: number;
    chapter?: string;
    baseOffset?: number;
  } = {},
): SpeakChunk[] {
  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;
  const minChars = options.minChars ?? DEFAULT_MIN_CHARS;
  const firstMax = options.firstChunkMax ?? FIRST_CHUNK_MAX;
  const out: SpeakChunk[] = [];
  const paragraphs = source.split(/\n{2,}/);
  let runningOffset = options.baseOffset ?? 0;
  let pending = "";

  const flush = (paragraphIndex: number, offset: number) => {
    if (!pending.trim()) return;
    const text = pending.trim();
    out.push({
      id: `chunk_${out.length}`,
      index: out.length,
      text,
      page: options.page,
      chapter: options.chapter,
      paragraphIndex,
      offset,
      hash: fnv1a(text),
    });
    pending = "";
  };

  for (let paragraphIndex = 0; paragraphIndex < paragraphs.length; paragraphIndex++) {
    const paragraph = paragraphs[paragraphIndex].replace(/\s+/g, " ").trim();
    if (!paragraph) {
      runningOffset += 2;
      continue;
    }
    const sentences = splitSentences(paragraph);
    for (const sentence of sentences) {
      const sentenceLimit = out.length === 0 ? firstMax : maxChars;
      for (const piece of segmentLongSentence(sentence, sentenceLimit)) {
        const limit = out.length === 0 ? firstMax : maxChars;
        if (pending && (pending.length + 1 + piece.length > limit || pending.length >= minChars * 2)) {
          flush(paragraphIndex, runningOffset);
        }
        pending = pending ? `${pending} ${piece}` : piece;
        if (pending.length >= limit) flush(paragraphIndex, runningOffset);
        runningOffset += piece.length + 1;
      }
    }
    if (pending.length >= minChars) flush(paragraphIndex, runningOffset);
    runningOffset += paragraph.length + 2;
  }
  flush(paragraphs.length, runningOffset);
  return out;
}

export function chunkDocument(
  source: string,
  options: { pageText?: string[]; chapters?: Array<{ title: string; text?: string }> } = {},
): SpeakChunk[] {
  if (options.pageText?.length) {
    return options.pageText.flatMap((text, index) =>
      chunkText(text, { page: index + 1, baseOffset: index * 100_000 }),
    );
  }
  if (options.chapters?.length) {
    return options.chapters.flatMap((chapter, index) =>
      chunkText(chapter.text ?? "", { chapter: chapter.title, baseOffset: index * 100_000 }),
    );
  }
  return chunkText(source);
}
