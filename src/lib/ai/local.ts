// Deterministic, offline study helpers. These never invent facts: every item is
// derived from a supplied document excerpt and retains its source reference.
import type { Citation } from "@/types";
import { repairLineWraps, splitSentences, splitWords } from "@/lib/text/tokenizer";

export interface GroundChunk {
  text: string;
  page?: number;
  chapter?: string;
  location?: { page?: number; chapter?: string };
}

export interface GeneratedFlashcard {
  front: string;
  back: string;
  sourceReference: string;
  type: "basic" | "cloze";
}

export interface GeneratedQuestion {
  id: string;
  type: "mcq" | "true-false" | "cloze";
  prompt: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
  sourceReference: string;
  sourceSnippet: string;
}

export interface GeneratedQuiz {
  title: string;
  questions: GeneratedQuestion[];
}

export interface LocalAskResult {
  answer: string;
  citations: Citation[];
}

function chunkLabel(chunk: GroundChunk): string {
  if (chunk.page) return `p.${chunk.page}`;
  if (chunk.chapter) return chunk.chapter;
  return "document";
}

function chunkCitation(chunk: GroundChunk): Citation {
  return {
    page: chunk.page,
    snippet: chunk.text.slice(0, 220),
    location: chunk.location ?? { page: chunk.page, chapter: chunk.chapter },
  };
}

function excerptSentences(chunks: GroundChunk[]): Array<{ sentence: string; chunk: GroundChunk }> {
  const out: Array<{ sentence: string; chunk: GroundChunk }> = [];
  for (const chunk of chunks) {
    for (const sentence of splitSentences(repairLineWraps(chunk.text))) {
      const clean = sentence.replace(/\s+/g, " ").trim();
      if (clean.length >= 35 && clean.length <= 420) out.push({ sentence: clean, chunk });
    }
  }
  return out;
}

function frequencyScore(sentence: string): number {
  const words = splitWords(sentence.toLowerCase()).filter((word) => word.length > 3);
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  let score = 0;
  for (const word of words) score += counts.get(word) ?? 0;
  return score / Math.max(1, words.length);
}

export function localAnswer(question: string, chunks: GroundChunk[]): LocalAskResult {
  if (chunks.length === 0) {
    return {
      answer:
        "I could not find relevant passages in this document. No external AI model was used, so I will not guess.",
      citations: [],
    };
  }
  const query = new Set(splitWords(question.toLowerCase()));
  const ranked = [...chunks].sort((a, b) => {
    const score = (chunk: GroundChunk) =>
      splitWords(chunk.text.toLowerCase()).reduce((total, word) => total + (query.has(word) ? 1 : 0), 0);
    return score(b) - score(a);
  });
  const selected = ranked.slice(0, 4);
  const lines = selected.map(
    (chunk, index) => `[s${index + 1}] ${chunkLabel(chunk)} — ${chunk.text.slice(0, 420).replace(/\s+/g, " ")}`,
  );
  return {
    answer: [
      "Local document-only mode found these source passages. No external AI model was used, so this is an extractive answer rather than an interpretation.",
      "",
      ...lines,
      "",
      "Use a configured server AI provider for a synthesized explanation; every claim will still be checked against these excerpts.",
    ].join("\n"),
    citations: selected.map(chunkCitation),
  };
}

export function localSummary(chunks: GroundChunk[], maxPoints = 5): string {
  const candidates = excerptSentences(chunks)
    .map((item, index) => ({ ...item, index, score: frequencyScore(item.sentence) }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const seen = new Set<string>();
  const points: string[] = [];
  for (const item of candidates) {
    const key = item.sentence.toLowerCase().slice(0, 80);
    if (seen.has(key)) continue;
    seen.add(key);
    points.push(`- ${item.sentence} _[${chunkLabel(item.chunk)}]_`);
    if (points.length >= maxPoints) break;
  }
  return points.length
    ? `## Local extractive summary\n\n${points.join("\n")}\n\n_Source: exact sentences selected from the document; not AI-generated prose._`
    : "No sufficiently long sentences were available for an extractive summary.";
}

export function localFlashcards(chunks: GroundChunk[], count = 8): GeneratedFlashcard[] {
  const candidates = excerptSentences(chunks);
  const cards: GeneratedFlashcard[] = [];
  const used = new Set<string>();
  for (const { sentence, chunk } of candidates) {
    const words = splitWords(sentence);
    const contentWords = words
      .map((word, index) => ({ word, index }))
      .filter(({ word }) => /^[\p{L}\p{N}][\p{L}\p{N}'’-]{3,}$/u.test(word));
    if (contentWords.length < 4) continue;
    const target = contentWords[Math.min(2, contentWords.length - 1)];
    const key = `${sentence.slice(0, 60)}:${target.word}`;
    if (used.has(key)) continue;
    used.add(key);
    const masked = sentence.replace(target.word, "______");
    cards.push({
      front: `Complete the passage (${chunkLabel(chunk)}): “${masked}”`,
      back: target.word,
      sourceReference: `${chunkLabel(chunk)} — ${sentence}`,
      type: "cloze",
    });
    if (cards.length >= count) break;
  }
  return cards;
}

export function localQuiz(chunks: GroundChunk[], count = 5): GeneratedQuiz {
  const candidates = excerptSentences(chunks);
  const questions: GeneratedQuestion[] = [];
  for (let i = 0; i < candidates.length && questions.length < count; i++) {
    const { sentence, chunk } = candidates[i];
    const words = splitWords(sentence);
    const targets = words.filter((word) => /^[\p{L}][\p{L}'’-]{4,}$/u.test(word));
    if (targets.length < 5) continue;
    const answer = targets[Math.min(3, targets.length - 1)];
    const distractors = candidates
      .filter((_, index) => index !== i)
      .flatMap((item) => splitWords(item.sentence))
      .filter((word) => /^[\p{L}][\p{L}'’-]{4,}$/u.test(word) && word.toLowerCase() !== answer.toLowerCase())
      .filter((word, index, array) => array.indexOf(word) === index)
      .slice(0, 3);
    if (distractors.length < 3) continue;
    const options = [answer, ...distractors].sort((a, b) => a.localeCompare(b));
    questions.push({
      id: `q_${i + 1}`,
      type: "mcq",
      prompt: `Which word completes this passage? “${sentence.replace(answer, "______")}”`,
      options,
      correctAnswer: answer,
      explanation: `The exact source sentence contains “${answer}”.`,
      sourceReference: chunkLabel(chunk),
      sourceSnippet: sentence,
    });
  }
  return {
    title: "Document-grounded local quiz",
    questions,
  };
}

export function localNotes(chunks: GroundChunk[]): string {
  const sections = chunks.slice(0, 8).map((chunk, index) => {
    const first = splitSentences(chunk.text)[0] ?? chunk.text.slice(0, 120);
    return `## ${index + 1}. ${chunkLabel(chunk)}\n\n- ${first.replace(/\s+/g, " ").trim()}\n- Source excerpt: ${chunk.text
      .slice(0, 260)
      .replace(/\s+/g, " ")}`;
  });
  return `# Local study notes\n\n${sections.join("\n\n")}\n\n_Generated from exact document excerpts._`;
}
