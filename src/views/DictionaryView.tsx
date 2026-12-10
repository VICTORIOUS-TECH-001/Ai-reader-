import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { BookMarked, Search, Trash2, Volume2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, Spinner } from "@/components/ui";
import { lookupWord, saveWord, type DictionaryResult } from "@/lib/dict";
import { deleteVocabulary, listVocabulary, putVocabulary } from "@/lib/db/localStore";
import { cardState, dueCards, reviewVocabulary, type ReviewGrade } from "@/lib/srs/fsrs";
import { useApp } from "@/store/appStore";

export function DictionaryView() {
  const seed = useApp((state) => state.dictionarySeed);
  const setSeed = useApp((state) => state.setDictionarySeed);
  const doc = useApp((state) => state.activeDocument);
  const selection = useApp((state) => state.selection);
  const notify = useApp((state) => state.notify);
  const preferences = useApp((state) => state.preferences);
  const [word, setWord] = useState("");
  const [result, setResult] = useState<DictionaryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const vocabulary = useLiveQuery(() => listVocabulary(), [], []);
  const due = useMemo(() => dueCards(vocabulary ?? []), [vocabulary]);
  const review = due[Math.min(reviewIndex, Math.max(0, due.length - 1))];

  useEffect(() => {
    if (!seed) return;
    const clean = seed.split(/\s+/)[0] ?? seed;
    setWord(clean);
    setSeed(null);
    void search(clean);
  }, [seed]);

  async function search(value = word) {
    const clean = value.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const found = await lookupWord(clean);
      setResult(found);
      setWord(found.word);
    } catch (cause) {
      setResult(null);
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }

  async function addCurrent() {
    const clean = word.trim() || result?.word;
    if (!clean) return;
    await saveWord(clean, result ?? undefined, {
      documentId: doc?.id,
      page: selection?.page,
      context: selection?.text,
    });
    notify(`“${clean}” saved to vocabulary`, "success");
  }

  async function grade(value: ReviewGrade) {
    if (!review) return;
    await putVocabulary(reviewVocabulary(review, value));
    setRevealed(false);
    setReviewIndex((index) => index + 1);
  }

  function speak(value: string) {
    if (!("speechSynthesis" in window)) {
      notify("Speech synthesis is unavailable", "error");
      return;
    }
    const utterance = new SpeechSynthesisUtterance(value);
    utterance.rate = preferences.ttsSpeed;
    speechSynthesis.speak(utterance);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-counsel-glow">Dictionary & vocabulary</p>
        <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Words worth remembering</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>Network lookups time out after eight seconds. Cached definitions and saved words work offline.</p>
      </header>

      <Card className="space-y-3">
        <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void search(); }}>
          <label className="flex-1"><span className="sr-only">Look up a word</span><input className="input" value={word} onChange={(event) => setWord(event.target.value)} placeholder="Look up a word" /></label>
          <Button variant="primary" type="submit" disabled={loading || !word.trim()}><Search size={16} /> Look up</Button>
          <Button type="button" onClick={() => void addCurrent()} disabled={!word.trim()}><BookMarked size={16} /> Save word</Button>
        </form>
        {loading && <Spinner label="Looking up definition…" />}
        {error && <p className="text-sm text-counsel-bad" role="alert">{error} You can still save the word manually.</p>}
        {result && (
          <div className="rounded-lg border p-4" style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold">{result.word}</h2>
              {result.phonetic && <span className="text-sm" style={{ color: "var(--muted)" }}>{result.phonetic}</span>}
              <Badge tone={result.source === "cache" ? "good" : "ember"}>{result.source}</Badge>
              <Button className="ml-auto px-2 py-1 text-xs" onClick={() => speak(result.word)} aria-label={`Pronounce ${result.word}`}><Volume2 size={14} /></Button>
            </div>
            {result.partOfSpeech && <p className="mt-1 text-xs italic" style={{ color: "var(--muted)" }}>{result.partOfSpeech}</p>}
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
              {result.definitions.map((definition, index) => <li key={index}>{definition}</li>)}
            </ol>
            {result.examples.length > 0 && <p className="mt-3 text-xs" style={{ color: "var(--muted)" }}>Example: “{result.examples[0]}”</p>}
          </div>
        )}
      </Card>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold">Saved vocabulary ({vocabulary?.length ?? 0})</h2>
          {(vocabulary ?? []).length === 0 ? <EmptyState icon="🔤" title="No saved words" hint="Look up a word or save one manually for offline review." /> : (
            <div className="max-h-96 space-y-2 overflow-y-auto">
              {(vocabulary ?? []).map((entry) => (
                <div key={entry.id} className="flex items-start justify-between gap-2 rounded-lg p-2" style={{ background: "var(--surface-2)" }}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2"><span className="font-medium">{entry.word}</span><Badge>{cardState(entry.card as never)}</Badge></div>
                    <div className="truncate text-xs" style={{ color: "var(--muted)" }}>{entry.definition ?? entry.definitions?.[0] ?? "Manual entry"}</div>
                    {entry.context && <div className="mt-1 truncate text-xs italic" style={{ color: "var(--muted)" }}>“{entry.context}”</div>}
                  </div>
                  <Button variant="ghost" className="px-2 py-1" aria-label={`Delete ${entry.word}`} onClick={() => void deleteVocabulary(entry.id)}><Trash2 size={13} /></Button>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between"><h2 className="font-semibold">Vocabulary review</h2><Badge tone={due.length ? "ember" : "good"}>{due.length} due</Badge></div>
          {!review ? <EmptyState icon="✅" title="No words due" hint="Saved words will enter the FSRS review queue." /> : (
            <>
              <div className="rounded-xl border p-6 text-center" style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
                <div className="text-2xl font-semibold">{review.word}</div>
                {revealed && <div className="mt-4 text-sm">{review.definition ?? review.definitions?.join("; ") ?? "No definition saved"}</div>}
              </div>
              {!revealed ? <Button variant="primary" className="w-full" onClick={() => setRevealed(true)}>Show definition</Button> : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(["again", "hard", "good", "easy"] as ReviewGrade[]).map((value) => <Button key={value} onClick={() => void grade(value)}>{value[0].toUpperCase() + value.slice(1)}</Button>)}
                </div>
              )}
            </>
          )}
        </Card>
      </section>
    </div>
  );
}
