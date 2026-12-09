// Lightweight dictionary lookup using the free Dictionary API (dictionaryapi.dev).
// Cached in-memory; falls back gracefully when offline or when no result exists.
// AI-generated definitions are clearly separated in the UI by their source flag.

export interface DictResult {
  word: string;
  phonetic?: string;
  definitions: { partOfSpeech: string; meaning: string; example?: string }[];
}

const cache = new Map<string, DictResult | null>();

export async function lookupWord(word: string): Promise<DictResult | null> {
  const w = word.trim().toLowerCase().replace(/[^a-z'-]/g, "");
  if (!w) return null;
  if (cache.has(w)) return cache.get(w)!;
  try {
    const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(w)}`);
    if (!res.ok) {
      cache.set(w, null);
      return null;
    }
    const data = await res.json();
    const first = Array.isArray(data) ? data[0] : null;
    if (!first) {
      cache.set(w, null);
      return null;
    }
    const result: DictResult = {
      word: first.word ?? w,
      phonetic: first.phonetic,
      definitions: [],
    };
    for (const meaning of first.meanings ?? []) {
      for (const def of meaning.definitions ?? []) {
        result.definitions.push({
          partOfSpeech: meaning.partOfSpeech,
          meaning: def.definition,
          example: def.example,
        });
        if (result.definitions.length >= 4) break;
      }
      if (result.definitions.length >= 4) break;
    }
    cache.set(w, result);
    return result;
  } catch {
    cache.set(w, null);
    return null;
  }
}
