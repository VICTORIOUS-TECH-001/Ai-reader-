import { db, ownerId } from "@/lib/db/schema";
import type { VocabularyEntry } from "@/types";
import { sha256 } from "./hash";

const ENDPOINT = (import.meta.env.VITE_DICTIONARY_API || "https://api.dictionaryapi.dev").replace(/\/$/, "");

interface DictionaryApiEntry {
  word?: string;
  phonetic?: string;
  meanings?: Array<{
    partOfSpeech?: string;
    definitions?: Array<{ definition?: string; example?: string }>;
  }>;
}

export interface DictionaryResult {
  word: string;
  phonetic?: string;
  definitions: string[];
  partOfSpeech?: string;
  examples: string[];
  source: "cache" | "dictionary" | "local";
}

function cacheKey(word: string, language: string): string {
  return `${language}:${word.trim().toLowerCase()}`;
}

export async function lookupWord(
  word: string,
  options: { signal?: AbortSignal; language?: string } = {},
): Promise<DictionaryResult> {
  const language = options.language || "en";
  const clean = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").trim();
  if (!clean) throw new Error("Select a word first");
  const key = cacheKey(clean, language);
  const cached = await db.meta.get(`dict:${key}`);
  if (cached?.value) return { ...(cached.value as DictionaryResult), source: "cache" };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  const onAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const response = await fetch(`${ENDPOINT}/api/v2/entries/${language}/${encodeURIComponent(clean)}`, {
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Dictionary lookup returned ${response.status}`);
    const data = (await response.json()) as DictionaryApiEntry[];
    const entry = data[0];
    const definitions = (entry?.meanings ?? [])
      .flatMap((meaning) => (meaning.definitions ?? []).map((definition) => definition.definition))
      .filter((value): value is string => Boolean(value));
    if (!definitions.length) throw new Error("No definition found");
    const result: DictionaryResult = {
      word: entry?.word ?? clean,
      phonetic: entry?.phonetic,
      definitions,
      partOfSpeech: entry?.meanings?.[0]?.partOfSpeech,
      examples: (entry?.meanings ?? [])
        .flatMap((meaning) => (meaning.definitions ?? []).map((definition) => definition.example))
        .filter((value): value is string => Boolean(value)),
      source: "dictionary",
    };
    await db.meta.put({ key: `dict:${key}`, value: result, updatedAt: Date.now() });
    return result;
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new Error(
      `Dictionary unavailable: ${error instanceof Error ? error.message : String(error)}. You can still save the word to vocabulary for later.`,
      { cause: error },
    );
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", onAbort);
  }
}

export async function saveWord(
  word: string,
  result?: DictionaryResult,
  context?: { documentId?: string; page?: number; context?: string },
): Promise<VocabularyEntry> {
  const clean = word.trim();
  const id = await sha256(`vocab:${ownerId()}:${clean.toLowerCase()}`);
  const existing = await db.vocabulary.get(id);
  const entry: VocabularyEntry = {
    word: result?.word ?? clean,
    language: "en",
    phonetic: result?.phonetic,
    definitions: result?.definitions,
    partOfSpeech: result?.partOfSpeech,
    definition: result?.definitions?.[0],
    examples: result?.examples,
    source: result ? (result.source === "local" ? "local" : "dictionary") : "manual",
    context: context?.context,
    documentId: context?.documentId,
    page: context?.page,
    tags: [],
    createdAt: existing?.createdAt ?? Date.now(),
    ...existing,
    id,
  };
  await db.vocabulary.put({ ...entry, ownerId: ownerId() } as VocabularyEntry);
  return entry;
}
