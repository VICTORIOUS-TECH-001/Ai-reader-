import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { BrainCircuit, Plus, Sparkles, Check, RotateCcw } from "lucide-react";
import { db } from "@/lib/db/schema";
import { listFlashcards, putFlashcard } from "@/lib/db/localStore";
import {
  createCard,
  reviewCard,
  isDue,
  daysUntilDue,
  serializeCard,
  deserializeCard,
  type ReviewGrade,
} from "@/lib/srs/fsrs";
import { AIAssistant } from "@/lib/ai/manager";
import { session } from "@/lib/docSession";
import { useApp } from "@/store/appStore";
import { Button, Card, Field, EmptyState } from "@/components/ui";
import type { Flashcard } from "@/types";

const GRADES: { grade: ReviewGrade; label: string; cls: string }[] = [
  { grade: "again", label: "Again", cls: "bg-counsel-bad/20 text-counsel-bad border-counsel-bad/40" },
  { grade: "hard", label: "Hard", cls: "bg-counsel-warn/20 text-counsel-warn border-counsel-warn/40" },
  { grade: "good", label: "Good", cls: "bg-counsel-good/20 text-counsel-good border-counsel-good/40" },
  { grade: "easy", label: "Easy", cls: "bg-counsel-ember/20 text-counsel-glow border-counsel-ember/40" },
];

export function StudyView() {
  const activeDocId = useApp((s) => s.activeDocId);
  const cards = useLiveQuery(() => listFlashcards(), [], [] as Flashcard[]);
  const [queue, setQueue] = useState<Flashcard[]>([]);
  const [idx, setIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [generating, setGenerating] = useState(false);

  const due = useMemo(
    () => cards.filter((c) => !c.fsrsCard || isDue(deserializeCard(c.fsrsCard))),
    [cards],
  );

  function startReview() {
    setQueue(due);
    setIdx(0);
    setRevealed(false);
  }

  async function grade(g: ReviewGrade) {
    const card = queue[idx];
    if (!card) return;
    const prev = card.fsrsCard ? deserializeCard(card.fsrsCard) : createCard();
    const next = reviewCard(prev, g);
    await db.flashcards.update(card.id, {
      fsrsCard: serializeCard(next),
      updatedAt: Date.now(),
    });
    const nextIdx = idx + 1;
    if (nextIdx >= queue.length) {
      setQueue([]);
    } else {
      setIdx(nextIdx);
      setRevealed(false);
    }
  }

  async function addCard() {
    if (!front.trim()) return;
    await putFlashcard({
      id: `fc_${Date.now()}`,
      docId: activeDocId ?? undefined,
      front: front.trim(),
      back: back.trim(),
      type: "basic",
      tags: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    setFront("");
    setBack("");
  }

  async function generateFromDoc() {
    if (!activeDocId) return;
    const assistant = new AIAssistant();
    if (!assistant.isEnabled) {
      alert("AI provider is not configured. Add an API key in Settings to auto-generate cards.");
      return;
    }
    setGenerating(true);
    try {
      const chunks = await session.ensureChunks();
      const result = await assistant.generateJSON<{ cards: { front: string; back: string }[] }>(
        "Create 8 concise study flashcards (question/answer) from these excerpts. Respond as JSON: {\"cards\":[{\"front\":\"...\",\"back\":\"...\"}]}.",
        chunks,
      );
      const items = result.cards ?? [];
      for (const it of items) {
        await putFlashcard({
          id: `fc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          docId: activeDocId,
          front: it.front,
          back: it.back,
          type: "basic",
          tags: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      }
    } catch (e) {
      alert(`Generation failed: ${(e as Error).message}`);
    } finally {
      setGenerating(false);
    }
  }

  const current = queue[idx];

  return (
    <div className="flex flex-col h-full">
      <header className="flex items-center justify-between px-6 py-4 border-b border-counsel-line">
        <div>
          <h1 className="text-lg font-semibold flex items-center gap-2"><BrainCircuit size={18} /> Study & Spaced Repetition</h1>
          <p className="text-xs text-counsel-muted">Powered by ts-fsrs (FSRS). {due.length} due · {cards.length} total</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={generateFromDoc} disabled={generating}>
            <Sparkles size={15} /> {generating ? "Generating…" : "Generate from doc"}
          </Button>
          <Button variant="primary" onClick={startReview} disabled={due.length === 0}>
            <RotateCcw size={15} /> Review due ({due.length})
          </Button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        {current ? (
          <Card className="max-w-2xl mx-auto text-center">
            <p className="text-xs text-counsel-muted mb-2">Card {idx + 1} of {queue.length}</p>
            <div className="reader-prose text-xl min-h-[80px] flex items-center justify-center">{current.front}</div>
            {revealed && (
              <div className="mt-4 pt-4 border-t border-counsel-line text-counsel-ash">
                {current.back || <span className="text-counsel-muted">No answer provided.</span>}
                {current.sourceReference && <p className="text-xs text-counsel-muted mt-2">{current.sourceReference}</p>}
              </div>
            )}
            <div className="mt-6 flex items-center justify-center gap-2">
              {!revealed ? (
                <Button onClick={() => setRevealed(true)} className="btn-primary"><Check size={15} /> Show answer</Button>
              ) : (
                GRADES.map((g) => (
                  <button key={g.grade} className={`btn ${g.cls}`} onClick={() => grade(g.grade)}>
                    {g.label}
                  </button>
                ))
              )}
            </div>
          </Card>
        ) : (
          <div className="max-w-2xl mx-auto space-y-6">
            <EmptyState icon={<BrainCircuit size={40} className="text-counsel-muted" />} title="No cards due right now" hint="Add a card or generate from the open document." />
            <Card>
              <h3 className="font-semibold mb-3 flex items-center gap-2"><Plus size={16} /> Add a flashcard</h3>
              <div className="space-y-3">
                <Field label="Front (question / term)">
                  <textarea className="input min-h-[60px]" value={front} onChange={(e) => setFront(e.target.value)} />
                </Field>
                <Field label="Back (answer / definition)">
                  <textarea className="input min-h-[60px]" value={back} onChange={(e) => setBack(e.target.value)} />
                </Field>
                <Button variant="primary" onClick={addCard}><Plus size={15} /> Add</Button>
              </div>
            </Card>

            {cards.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-counsel-ash">All cards</h3>
                {cards.map((c) => {
                  const dueIn = c.fsrsCard ? daysUntilDue(deserializeCard(c.fsrsCard)) : 0;
                  return (
                    <Card key={c.id} className="flex items-center justify-between">
                      <div className="min-w-0">
                        <div className="truncate">{c.front}</div>
                        <div className="text-xs text-counsel-muted">{dueIn <= 0 ? "due" : `due in ${dueIn}d`}</div>
                      </div>
                      <button className="text-counsel-muted hover:text-counsel-bad" onClick={() => db.flashcards.delete(c.id)}>✕</button>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
