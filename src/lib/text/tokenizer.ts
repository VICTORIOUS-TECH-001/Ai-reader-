// Text segmentation utilities.
//
// Used by the speed reader, the TTS chunker, the audiobook pipeline and the
// quiz/flashcard generators. We prefer Intl.Segmenter (granularity "sentence")
// and fall back to a regex-based segmenter where it is unavailable (older
// runtimes / Node without full-icu).

export type SegmentUnit = "word" | "sentence" | "paragraph";

let sentenceSeg: Intl.Segmenter | null | undefined;
let wordSeg: Intl.Segmenter | null | undefined;

function getSegmenter(unit: "word" | "sentence"): Intl.Segmenter | null {
  if (unit === "sentence") {
    if (sentenceSeg !== undefined) return sentenceSeg;
    try {
      sentenceSeg = new Intl.Segmenter(undefined, { granularity: "sentence" });
    } catch {
      sentenceSeg = null;
    }
    return sentenceSeg;
  }
  if (wordSeg !== undefined) return wordSeg;
  try {
    wordSeg = new Intl.Segmenter(undefined, { granularity: "word" });
  } catch {
    wordSeg = null;
  }
  return wordSeg;
}

export function splitSentences(text: string): string[] {
  const seg = getSegmenter("sentence");
  if (seg) {
    const out: string[] = [];
    for (const part of seg.segment(text)) {
      if (part.isWordLike || part.segment.trim().length) out.push(part.segment);
    }
    return out.map((s) => s.trim()).filter(Boolean);
  }
  // Fallback: split on sentence boundaries, then re-attach trailing punctuation.
  return text
    .replace(/\s+/g, " ")
    .match(/[^.!?]+[.!?]*\s*/g)
    ?.map((s) => s.trim())
    .filter(Boolean) ?? [text.trim()].filter(Boolean);
}

export function splitWords(text: string): string[] {
  const seg = getSegmenter("word");
  if (seg) {
    const out: string[] = [];
    for (const part of seg.segment(text)) {
      if (part.isWordLike) out.push(part.segment);
    }
    return out;
  }
  return text.split(/\s+/).filter(Boolean);
}

export function splitParagraphs(text: string): string[] {
  return text
    .split(/\n{1,}/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/**
 * Lightweight sentence boundary normalization for extracted document text.
 * PDF text extraction often splits/merges lines arbitrarily; this repairs the
 * most common defects WITHOUT altering the actual meaning of the text.
 */
export function repairLineWraps(text: string): string {
  return text
    // join words split across a line break by a hyphen
    .replace(/(\w)-\n(\w)/g, "$1$2")
    // collapse single newlines inside a sentence to a space, keep paragraph breaks
    .replace(/(?<!\n)\n(?!\n)/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * Heuristic to detect whether a fragment looks like a legal/statutory citation
 * (e.g. "§ 14(2)", "Art. 5", "R v Smith [1992] 1 WLR 22", "42 U.S.C. § 1983").
 * Used by the legal reading mode so the TTS chunker never splits a citation.
 */
export function isCitationLike(token: string): boolean {
  return /\b(§|art\.?|article|s\.|sec\.?|section|u\.s\.c\.|r\.? v\.?|v\.|\[\d{4}\]|vol\.?|no\.?)\b/i.test(
    token,
  );
}
