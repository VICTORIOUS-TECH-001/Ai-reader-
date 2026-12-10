import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Check, ListChecks, Plus, Sparkles } from "lucide-react";
import { Badge, Button, Card, ConfirmDialog, EmptyState, Modal, Segmented, Spinner } from "@/components/ui";
import { AIAssistant, type DocChunk } from "@/lib/ai/manager";
import { configFromPreferences } from "@/lib/ai/config";
import { session } from "@/lib/docSession";
import {
  deleteNote,
  listFlashcards,
  listNotes,
  listQuizzes,
  listVocabulary,
  putFlashcard,
  putNote,
  putQuiz,
  putQuizAttempt,
  putVocabulary,
} from "@/lib/db/localStore";
import { cardState, dueCards, newCard, reviewFlashcard, reviewVocabulary, type ReviewGrade } from "@/lib/srs/fsrs";
import { useApp } from "@/store/appStore";
import type { Quiz, QuizAttempt, StudyNote } from "@/types";

type Tab = "notes" | "cards" | "quiz" | "reviews";

export function StudyView() {
  const doc = useApp((state) => state.activeDocument);
  const preferences = useApp((state) => state.preferences);
  const notify = useApp((state) => state.notify);
  const setView = useApp((state) => state.setView);
  const [tab, setTab] = useState<Tab>("reviews");
  const [chunks, setChunks] = useState<DocChunk[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notes = useLiveQuery(() => listNotes(doc?.id), [doc?.id], []);
  const cards = useLiveQuery(() => listFlashcards(doc?.id), [doc?.id], []);
  const quizzes = useLiveQuery(() => listQuizzes(doc?.id), [doc?.id], []);
  const vocabulary = useLiveQuery(() => listVocabulary(), [], []);
  const assistant = useMemo(() => new AIAssistant(configFromPreferences(preferences)), [preferences]);

  const [noteDraft, setNoteDraft] = useState<StudyNote | null>(null);
  const [cardDraft, setCardDraft] = useState<{ front: string; back: string } | null>(null);
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [attempt, setAttempt] = useState<QuizAttempt | null>(null);
  const [deleteNoteId, setDeleteNoteId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [reviewIndex, setReviewIndex] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void (doc ? session.open(doc).then(() => session.ensureChunks()) : session.ensureChunks())
      .then((result) => { if (!cancelled) setChunks(result); })
      .catch((cause: Error) => { if (!cancelled) setError(cause.message); });
    return () => { cancelled = true; };
  }, [doc?.id]);

  const dueFlashcards = useMemo(() => dueCards(cards ?? []), [cards]);
  const dueVocabulary = useMemo(() => dueCards(vocabulary ?? []), [vocabulary]);
  const reviewItems = useMemo(
    () => [
      ...dueFlashcards.map((item) => ({ kind: "card" as const, item })),
      ...dueVocabulary.map((item) => ({ kind: "vocab" as const, item })),
    ],
    [dueFlashcards, dueVocabulary],
  );
  const activeReview = reviewItems[Math.min(reviewIndex, Math.max(0, reviewItems.length - 1))];

  async function generate(action: "notes" | "cards" | "quiz") {
    setBusy(true);
    setError(null);
    try {
      if (action === "notes") {
        const content = await assistant.generateNotes(chunks);
        const now = Date.now();
        await putNote({
          id: `note_${crypto.randomUUID()}`,
          documentId: doc?.id,
          title: `Study notes · ${doc?.title ?? "Local"}`,
          content,
          type: "ai",
          tags: ["study", "grounded"],
          createdAt: now,
          updatedAt: now,
        });
        notify("Grounded study notes saved", "success");
      } else if (action === "cards") {
        const generated = await assistant.generateFlashcards(chunks, 8);
        const now = Date.now();
        for (const card of generated) {
          await putFlashcard({
            id: `fc_${crypto.randomUUID()}`,
            documentId: doc?.id,
            front: card.front,
            back: card.back,
            sourceReference: card.sourceReference,
            type: card.type === "cloze" ? "cloze" : "basic",
            metadata: { generator: assistant.mode, grounded: true },
            card: newCard(),
            createdAt: now,
            updatedAt: now,
          });
        }
        notify(`${generated.length} grounded flashcards saved`, "success");
      } else {
        const generated = await assistant.generateQuiz(chunks, 5);
        const quiz: Quiz = {
          id: `quiz_${crypto.randomUUID()}`,
          documentId: doc?.id,
          title: generated.title,
          questions: generated.questions.map((question) => ({
            ...question,
            type: question.type === "mcq" ? "mcq" : "short-answer",
          })),
          settings: { count: generated.questions.length, difficulty: "medium", types: ["mcq"] },
          createdAt: Date.now(),
        };
        await putQuiz(quiz);
        notify(`“${quiz.title}” saved`, "success");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  async function saveNote() {
    if (!noteDraft?.title.trim()) return;
    const now = Date.now();
    await putNote({ ...noteDraft, title: noteDraft.title.trim(), updatedAt: now });
    setNoteDraft(null);
    notify("Note saved", "success");
  }

  async function saveCard() {
    if (!cardDraft?.front.trim() || !cardDraft.back.trim()) return;
    const now = Date.now();
    await putFlashcard({
      id: `fc_${crypto.randomUUID()}`,
      documentId: doc?.id,
      front: cardDraft.front.trim(),
      back: cardDraft.back.trim(),
      type: "basic",
      metadata: { manual: true },
      card: newCard(),
      createdAt: now,
      updatedAt: now,
    });
    setCardDraft(null);
    notify("Flashcard added", "success");
  }

  async function grade(gradeValue: ReviewGrade) {
    if (!activeReview) return;
    if (activeReview.kind === "card") {
      await putFlashcard(reviewFlashcard(activeReview.item, gradeValue));
    } else {
      await putVocabulary(reviewVocabulary(activeReview.item, gradeValue));
    }
    setRevealed(false);
    setReviewIndex((value) => value + 1);
  }

  function startQuiz(quiz: Quiz) {
    setActiveQuiz(quiz);
    setAnswers({});
    setAttempt(null);
  }

  async function submitQuiz() {
    if (!activeQuiz) return;
    const correct = activeQuiz.questions.filter(
      (question) => (answers[question.id] ?? "").trim().toLowerCase() === question.correctAnswer.trim().toLowerCase(),
    ).length;
    const result: QuizAttempt = {
      id: `attempt_${crypto.randomUUID()}`,
      quizId: activeQuiz.id,
      answers,
      score: activeQuiz.questions.length ? (correct / activeQuiz.questions.length) * 100 : 0,
      durationMs: 0,
      topicScores: {},
      completedAt: Date.now(),
      createdAt: Date.now(),
    };
    await putQuizAttempt(result);
    setAttempt(result);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-counsel-glow">Study & memory</p>
          <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Turn reading into recall</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
            Source-grounded notes, flashcards and quizzes; FSRS scheduling runs locally.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="ember">{assistant.providerLabel}</Badge>
          <Segmented
            label="Study section"
            value={tab}
            onChange={setTab}
            options={[
              { value: "reviews", label: "Reviews" },
              { value: "notes", label: "Notes" },
              { value: "cards", label: "Cards" },
              { value: "quiz", label: "Quizzes" },
            ]}
          />
        </div>
      </header>

      {busy && <Card><Spinner label="Generating source-grounded study material…" /></Card>}
      {error && <Card className="text-sm text-counsel-bad" role="alert">{error}</Card>}

      {tab === "reviews" && (
        <section className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Card className="min-h-[320px]">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-semibold">Due reviews</h2>
              <Badge tone={reviewItems.length ? "ember" : "good"}>{reviewItems.length} due</Badge>
            </div>
            {!activeReview ? (
              <EmptyState icon="✅" title="All caught up" hint="Generate flashcards or save vocabulary words to build a review queue." action={<Button onClick={() => setTab("cards")}>Open flashcards</Button>} />
            ) : (
              <div className="space-y-5">
                <div className="text-xs" style={{ color: "var(--muted)" }}>
                  {activeReview.kind === "card" ? "Flashcard" : "Vocabulary"} · {cardState(activeReview.item.card as never)} · {reviewIndex + 1} of {reviewItems.length}
                </div>
                <div className="rounded-xl border p-6 text-center" style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
                  <div className="text-lg font-semibold">
                    {activeReview.kind === "card" ? activeReview.item.front : activeReview.item.word}
                  </div>
                  {revealed && (
                    <div className="mt-4 border-t pt-4" style={{ borderColor: "var(--line)" }}>
                      {activeReview.kind === "card" ? activeReview.item.back : activeReview.item.definition ?? activeReview.item.definitions?.join("; ") ?? "No definition saved"}
                      {activeReview.kind === "card" && activeReview.item.sourceReference && <p className="mt-2 text-xs" style={{ color: "var(--muted)" }}>Source: {activeReview.item.sourceReference}</p>}
                    </div>
                  )}
                </div>
                {!revealed ? (
                  <Button variant="primary" className="w-full" onClick={() => setRevealed(true)}>Show answer</Button>
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(["again", "hard", "good", "easy"] as ReviewGrade[]).map((value) => (
                      <Button key={value} onClick={() => void grade(value)}>{value[0].toUpperCase() + value.slice(1)}</Button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>
          <Card className="space-y-3">
            <h2 className="font-semibold">Memory overview</h2>
            <StatLine label="Flashcards" value={(cards ?? []).length} />
            <StatLine label="Vocabulary words" value={(vocabulary ?? []).length} />
            <StatLine label="Due now" value={reviewItems.length} />
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Scheduling uses ts-fsrs 4.5.2 with fuzzing enabled. Review state stays in IndexedDB and works offline.
            </p>
            <Button onClick={() => setView("dictionary")}>Open dictionary</Button>
          </Card>
        </section>
      )}

      {tab === "notes" && (
        <section className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => setNoteDraft({ id: `note_${crypto.randomUUID()}`, documentId: doc?.id, title: "", content: "", type: "manual", tags: [], createdAt: Date.now(), updatedAt: Date.now() })}><Plus size={15} /> New note</Button>
            <Button onClick={() => void generate("notes")} disabled={busy}><Sparkles size={15} /> Generate grounded notes</Button>
          </div>
          {(notes ?? []).length === 0 ? <Card><EmptyState icon="📝" title="No notes for this document" hint="Create a note manually or generate exact-source study notes." /></Card> : (
            <div className="grid gap-3 md:grid-cols-2">
              {(notes ?? []).map((note) => (
                <Card key={note.id} className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold">{note.title}</h3>
                    <Badge>{note.type}</Badge>
                  </div>
                  <p className="line-clamp-5 whitespace-pre-wrap text-sm" style={{ color: "var(--muted)" }}>{note.content}</p>
                  <div className="flex flex-wrap gap-2">
                    {note.tags.map((tag) => <Badge key={tag}>{tag}</Badge>)}
                    {note.sourceQuote && <span className="text-xs" style={{ color: "var(--muted)" }}>“{note.sourceQuote.slice(0, 80)}…”</span>}
                  </div>
                  <div className="flex gap-2">
                    <Button className="px-2 py-1 text-xs" onClick={() => setNoteDraft(note)}>Edit</Button>
                    <Button className="px-2 py-1 text-xs" variant="danger" onClick={() => setDeleteNoteId(note.id)}>Delete</Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "cards" && (
        <section className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => setCardDraft({ front: "", back: "" })}><Plus size={15} /> New card</Button>
            <Button onClick={() => void generate("cards")} disabled={busy}><Sparkles size={15} /> Generate from document</Button>
          </div>
          {(cards ?? []).length === 0 ? <Card><EmptyState icon="🧠" title="No flashcards yet" hint="Add a card manually or generate cloze cards from exact document sentences." /></Card> : (
            <div className="grid gap-3 md:grid-cols-2">
              {(cards ?? []).map((card) => (
                <Card key={card.id} className="space-y-2">
                  <div className="flex justify-between"><Badge tone="ember">{cardState(card.card as never)}</Badge><span className="text-xs" style={{ color: "var(--muted)" }}>{card.type}</span></div>
                  <div className="font-medium">{card.front}</div>
                  <details><summary className="cursor-pointer text-sm text-counsel-glow">Reveal answer</summary><p className="mt-2 text-sm">{card.back}</p></details>
                  {card.sourceReference && <p className="text-xs" style={{ color: "var(--muted)" }}>Source: {card.sourceReference}</p>}
                </Card>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "quiz" && (
        <section className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => void generate("quiz")} disabled={busy}><Sparkles size={15} /> Generate grounded quiz</Button>
          </div>
          {(quizzes ?? []).length === 0 ? <Card><EmptyState icon="✅" title="No quizzes yet" hint="Generate questions from exact document passages; every answer includes a source snippet." /></Card> : (
            <div className="grid gap-3 md:grid-cols-2">
              {(quizzes ?? []).map((quiz) => (
                <Card key={quiz.id} className="space-y-2">
                  <div className="flex items-start justify-between gap-2"><h3 className="font-semibold">{quiz.title}</h3><Badge>{quiz.questions.length} questions</Badge></div>
                  <p className="text-xs" style={{ color: "var(--muted)" }}>Created {new Date(quiz.createdAt).toLocaleDateString()}</p>
                  <Button className="text-xs" onClick={() => startQuiz(quiz)}><ListChecks size={14} /> Start quiz</Button>
                </Card>
              ))}
            </div>
          )}
        </section>
      )}

      <Modal open={noteDraft !== null} title={noteDraft?.title ? "Edit note" : "New note"} onClose={() => setNoteDraft(null)} width="md"
        footer={<><Button onClick={() => setNoteDraft(null)}>Cancel</Button><Button variant="primary" onClick={() => void saveNote()}>Save note</Button></>}>
        <div className="space-y-3">
          <label className="block space-y-1"><span className="label">Title</span><input className="input" value={noteDraft?.title ?? ""} onChange={(event) => setNoteDraft((draft) => draft ? { ...draft, title: event.target.value } : draft)} /></label>
          <label className="block space-y-1"><span className="label">Content</span><textarea className="input min-h-48" value={noteDraft?.content ?? ""} onChange={(event) => setNoteDraft((draft) => draft ? { ...draft, content: event.target.value } : draft)} /></label>
          <label className="block space-y-1"><span className="label">Tags (comma separated)</span><input className="input" value={noteDraft?.tags.join(", ") ?? ""} onChange={(event) => setNoteDraft((draft) => draft ? { ...draft, tags: event.target.value.split(",").map((tag) => tag.trim()).filter(Boolean) } : draft)} /></label>
        </div>
      </Modal>

      <Modal open={cardDraft !== null} title="New flashcard" onClose={() => setCardDraft(null)} width="sm"
        footer={<><Button onClick={() => setCardDraft(null)}>Cancel</Button><Button variant="primary" onClick={() => void saveCard()}>Save card</Button></>}>
        <div className="space-y-3">
          <label className="block space-y-1"><span className="label">Front</span><textarea className="input" value={cardDraft?.front ?? ""} onChange={(event) => setCardDraft((draft) => draft ? { ...draft, front: event.target.value } : draft)} /></label>
          <label className="block space-y-1"><span className="label">Back</span><textarea className="input" value={cardDraft?.back ?? ""} onChange={(event) => setCardDraft((draft) => draft ? { ...draft, back: event.target.value } : draft)} /></label>
        </div>
      </Modal>

      <Modal open={activeQuiz !== null} title={activeQuiz?.title ?? "Quiz"} description="Answer all questions, then submit to see grounded explanations." onClose={() => setActiveQuiz(null)} width="lg"
        footer={<><Button onClick={() => setActiveQuiz(null)}>Close</Button>{!attempt && <Button variant="primary" onClick={() => void submitQuiz()}><Check size={15} /> Submit</Button>}</>}>
        <div className="space-y-5">
          {activeQuiz?.questions.map((question, index) => (
            <div key={question.id} className="space-y-2">
              <div className="font-medium">{index + 1}. {question.prompt}</div>
              {question.options?.length ? (
                <div className="grid gap-1 sm:grid-cols-2">
                  {question.options.map((option) => (
                    <label key={option} className="flex items-center gap-2 rounded-lg p-2 text-sm" style={{ background: "var(--surface-2)" }}>
                      <input type="radio" name={question.id} value={option} checked={answers[question.id] === option} onChange={(event) => setAnswers((current) => ({ ...current, [question.id]: event.target.value }))} />
                      {option}
                    </label>
                  ))}
                </div>
              ) : (
                <input className="input" value={answers[question.id] ?? ""} onChange={(event) => setAnswers((current) => ({ ...current, [question.id]: event.target.value }))} placeholder="Your answer" />
              )}
              {attempt && (
                <p className={`text-xs ${answers[question.id] === question.correctAnswer ? "text-counsel-good" : "text-counsel-bad"}`}>
                  Correct: {question.correctAnswer}. {question.explanation} <em>{question.sourceReference}</em>
                </p>
              )}
            </div>
          ))}
          {attempt && <Card><div className="text-lg font-semibold">Score: {Math.round(attempt.score ?? 0)}%</div><p className="text-xs" style={{ color: "var(--muted)" }}>Attempt saved locally.</p></Card>}
        </div>
      </Modal>

      <ConfirmDialog open={Boolean(deleteNoteId)} title="Delete note?" message="The note is soft-deleted locally and removed from this list." confirmLabel="Delete" danger onCancel={() => setDeleteNoteId(null)} onConfirm={() => { if (deleteNoteId) void deleteNote(deleteNoteId); setDeleteNoteId(null); }} />
    </div>
  );
}

function StatLine({ label, value }: { label: string; value: number }) {
  return <div className="flex items-center justify-between border-b py-2 text-sm" style={{ borderColor: "var(--line)" }}><span style={{ color: "var(--muted)" }}>{label}</span><span className="font-semibold">{value}</span></div>;
}
