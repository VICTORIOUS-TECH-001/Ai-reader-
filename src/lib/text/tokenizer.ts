// Text normalization and tokenization. Abbreviations, citations, hyphenated
// line wraps, numbers, URLs and legal references survive as single tokens.
export function repairLineWraps(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/­/g, "")
    .replace(/([A-Za-z])-\n([A-Za-z])/g, "$1$2")
    .replace(/([\p{L}\p{N}])\n([\p{L}\p{N}])/gu, (_, a: string, b: string) =>
      /[.!?:;]/.test(a) ? `${a}\n${b}` : `${a} ${b}`,
    )
    .replace(/[ \t]+/g, " ");
}

const ABBREVIATIONS = new Set([
  "dr", "mr", "mrs", "ms", "prof", "sr", "jr", "st", "mt", "vs", "etc", "e.g", "i.e",
  "fig", "no", "vol", "pp", "para", "art", "sec", "inc", "ltd", "co", "u.s", "u.k",
  "hon", "rev", "gen", "col", "capt", "sgt", "esq", "approx", "cf", "ibid", "id",
]);

const CITATION_RE = /^(?:\d+\s+[A-Z][\w.'&-]*(?:\s+[A-Z][\w.'&-]*){0,4}\s+)?\d+\s+[A-Z][\w.'&-]*\s+\d+$|^\d+\s+U\.S\.C\.\s+§+\s*\d+|^\d+\s+S\.\s*Ct\.\s+\d+|^\d+\s+F\.\s*(?:2d|3d|4th)\s+\d+/;

export function splitSentences(text: string): string[] {
  const normalized = repairLineWraps(text);
  const out: string[] = [];
  let current = "";
  const parts = normalized.split(/([.!?]+["')\]]?\s+|[\n]{2,})/);
  for (let partIndex = 0; partIndex < parts.length; partIndex++) {
    const part = parts[partIndex];
    if (!part) continue;
    current += part;
    const isBreak = /[.!?]+["')\]]?\s+$/.test(part) || /\n{2,}/.test(part);
    if (!isBreak) continue;
    const trimmed = current.trim();
    const words = trimmed.split(/\s+/);
    const last = words[words.length - 1]?.replace(/[.!?]+["')\]]?$/, "").toLowerCase() ?? "";
    const next = parts[partIndex + 1] ?? "";
    const startsLower = /^\s*[a-z]/.test(next);
    const numericNext = /^\s*\d/.test(next);
    const abbrev = ABBREVIATIONS.has(last) || /^[A-Z]\.?$/.test(last);
    const citation = CITATION_RE.test(trimmed.replace(/[.!?]$/, ""));
    if (abbrev || citation || startsLower || numericNext) continue;
    if (trimmed.length > 1) out.push(trimmed);
    current = "";
  }
  if (current.trim().length > 1) out.push(current.trim());
  return out;
}

export function splitWords(text: string): string[] {
  return text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*|[^\s]/gu) ?? [];
}

export function isSpeakable(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text);
}

export interface Token {
  text: string;
  index: number;
  start: number;
  end: number;
  isWord: boolean;
  pause: number;
  emphasis: number;
  orp: number;
}

export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  const regex = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*(?:[.,!?;:…](?:["')\]]+)?)*|https?:\/\/[^\s]+|[^\s]/gu;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = regex.exec(text))) {
    const word = match[0];
    const isWord = /^[\p{L}\p{N}]/u.test(word);
    const length = isWord ? word.replace(/[^\p{L}\p{N}]/gu, "").length : 1;
    const punctuationPause = /[.!?]$/.test(word)
      ? 1.9
      : /[,;:]$/.test(word)
        ? 1.4
        : /[—–]$/.test(word)
          ? 1.3
          : 1;
    const clausePause = /^(however|therefore|moreover|nevertheless|furthermore|although)$/i.test(word)
      ? 1.2
      : 1;
    tokens.push({
      text: word,
      index: index++,
      start: match.index,
      end: match.index + word.length,
      isWord,
      pause: punctuationPause * clausePause * (length > 12 ? 1.25 : 1),
      emphasis: /^[A-Z]{2,}$/.test(word) ? 1.1 : 1,
      orp: Math.min(4, Math.floor(length / 2)),
    });
  }
  return tokens;
}

export function formatORP(word: string): { before: string; focus: string; after: string } {
  const letters = [...word];
  const pivot = Math.min(letters.length - 1, Math.floor((letters.length - 1) / 3));
  return {
    before: letters.slice(0, pivot).join(""),
    focus: letters[pivot] ?? "",
    after: letters.slice(pivot + 1).join(""),
  };
}
