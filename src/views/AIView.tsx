import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { BookOpen, Brain, Copy, Database, FileQuestion, ListChecks, NotebookPen, Plus, Send, ShieldAlert, Sparkles, Trash2 } from "lucide-react";
import { Badge, Button, EmptyState, Spinner } from "@/components/ui";
import { AIAssistant, type DocChunk } from "@/lib/ai/manager";
import { configFromPreferences } from "@/lib/ai/config";
import { session } from "@/lib/docSession";
import {
  listConversations,
  putConversation,
  putFlashcard,
  putNote,
  putQuiz,
} from "@/lib/db/localStore";
import { getRagStatus, indexDocument, RagApiError } from "@/lib/rag/client";
import type { RagStatus } from "@/lib/rag/types";
import { useApp } from "@/store/appStore";
import type { AIConversation, AIMessage, Flashcard, Quiz, StudyNote } from "@/types";

const UNAUTHENTICATED_STATUS: RagStatus = {
  authenticated: false,
  configured: false,
  documents: [],
  sharedChunks: 0,
  adminStudio: "/admin.html",
};

function newConversation(docId?: string): AIConversation {
  const now = Date.now();
  return {
    id: `chat_${crypto.randomUUID()}`,
    documentId: docId,
    title: "New grounded conversation",
    messages: [],
    sourceReferences: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function AIView() {
  const doc = useApp((state) => state.activeDocument);
  const preferences = useApp((state) => state.preferences);
  const updatePreferences = useApp((state) => state.updatePreferences);
  const aiSeed = useApp((state) => state.aiSeed);
  const setAiSeed = useApp((state) => state.setAiSeed);
  const notify = useApp((state) => state.notify);
  const setView = useApp((state) => state.setView);
  const [chunks, setChunks] = useState<DocChunk[]>([]);
  const [conversation, setConversation] = useState<AIConversation>(() => newConversation(doc?.id));
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ragStatus, setRagStatus] = useState<RagStatus | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const conversations = useLiveQuery(() => listConversations(doc?.id), [doc?.id], []);
  const assistant = useMemo(
    () => new AIAssistant(configFromPreferences(preferences, doc?.id)),
    [preferences, doc?.id],
  );

  const refreshRagStatus = useCallback(async () => {
    if (preferences.aiMode !== "rag") {
      setRagStatus(null);
      return;
    }
    try {
      setRagStatus(await getRagStatus());
    } catch (cause) {
      if (cause instanceof RagApiError && cause.status === 401) setRagStatus(UNAUTHENTICATED_STATUS);
      else setRagStatus(null);
    }
  }, [preferences.aiMode]);

  useEffect(() => {
    void refreshRagStatus();
  }, [refreshRagStatus, doc?.id]);

  useEffect(() => {
    let cancelled = false;
    void (doc ? session.open(doc).then(() => session.ensureChunks()) : session.ensureChunks())
      .then((result) => {
        if (!cancelled) setChunks(result);
      })
      .catch((cause: Error) => {
        if (!cancelled) setError(cause.message);
      });
    return () => { cancelled = true; };
  }, [doc?.id]);

  useEffect(() => {
    if (aiSeed) {
      setInput(`Explain this passage and cite the source:\n\n“${aiSeed}”`);
      setAiSeed(null);
    }
  }, [aiSeed, setAiSeed]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [conversation.messages]);

  async function persist(next: AIConversation) {
    setConversation(next);
    await putConversation(next);
  }

  function appendMessage(message: AIMessage, base: AIConversation = conversation): AIConversation {
    const next: AIConversation = {
      ...base,
      title: base.messages.length === 0 && message.role === "user" ? message.content.slice(0, 60) : base.title,
      messages: [...base.messages, message],
      updatedAt: Date.now(),
    };
    void persist(next);
    return next;
  }

  async function handleIndex() {
    if (!doc || chunks.length === 0 || indexing) return;
    setIndexing(true);
    setError(null);
    try {
      const result = await indexDocument({
        documentId: doc.id,
        title: doc.title,
        format: doc.format,
        hash: doc.hash,
        metadata: { sourceName: doc.sourceName },
        chunks: chunks.slice(0, 400).map((chunk) => ({
          text: chunk.text.slice(0, 8_000),
          page: chunk.page,
          chapter: chunk.chapter,
          location: chunk.location as Record<string, unknown> | undefined,
        })),
      });
      notify(`Indexed ${result.chunkCount} passages in Neon`, "success");
      await refreshRagStatus();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setError(
        message.includes("sync session")
          ? `${message} Open Settings → Optional metadata sync first.`
          : message,
      );
    } finally {
      setIndexing(false);
    }
  }

  async function send(question = input) {
    const text = question.trim();
    if (!text || busy) return;
    setInput("");
    setError(null);
    const withUser = appendMessage({ id: `m_${crypto.randomUUID()}`, role: "user", content: text, createdAt: Date.now() });
    setBusy(true);
    try {
      const result = await assistant.ask(text, chunks);
      appendMessage(
        {
          id: `m_${crypto.randomUUID()}`,
          role: "assistant",
          content: result.answer,
          citations: result.citations,
          createdAt: Date.now(),
        },
        withUser,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  async function runAction(action: "summary" | "notes" | "flashcards" | "quiz") {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (action === "summary") {
        const answer = await assistant.generateSummary(chunks);
        appendMessage({ id: `m_${crypto.randomUUID()}`, role: "assistant", content: answer, createdAt: Date.now() });
      } else if (action === "notes") {
        const content = await assistant.generateNotes(chunks);
        const now = Date.now();
        const note: StudyNote = {
          id: `note_${crypto.randomUUID()}`,
          documentId: doc?.id,
          title: `Study notes · ${doc?.title ?? "Local"}`,
          content,
          type: "ai",
          tags: ["study", "grounded"],
          createdAt: now,
          updatedAt: now,
        };
        await putNote(note);
        appendMessage({ id: `m_${crypto.randomUUID()}`, role: "assistant", content: `Saved study notes:\n\n${content}`, createdAt: Date.now() });
        notify("Study notes saved", "success");
      } else if (action === "flashcards") {
        const generated = await assistant.generateFlashcards(chunks, 8);
        const now = Date.now();
        for (const card of generated) {
          const item: Flashcard = {
            id: `fc_${crypto.randomUUID()}`,
            documentId: doc?.id,
            front: card.front,
            back: card.back,
            sourceReference: card.sourceReference,
            type: card.type === "cloze" ? "cloze" : "basic",
            metadata: { generator: assistant.mode, grounded: true },
            createdAt: now,
            updatedAt: now,
          };
          await putFlashcard(item);
        }
        appendMessage({ id: `m_${crypto.randomUUID()}`, role: "assistant", content: `Saved ${generated.length} source-grounded flashcards. Open Study to review them.`, createdAt: Date.now() });
        notify(`${generated.length} flashcards saved`, "success");
      } else {
        const generated = await assistant.generateQuiz(chunks, 5);
        const quiz: Quiz = {
          id: `quiz_${crypto.randomUUID()}`,
          documentId: doc?.id,
          title: generated.title,
          questions: generated.questions.map((question) => ({ ...question, type: question.type === "mcq" ? "mcq" : "short-answer" })),
          settings: { count: generated.questions.length, difficulty: "medium", types: ["mcq"] },
          createdAt: Date.now(),
        };
        await putQuiz(quiz);
        appendMessage({ id: `m_${crypto.randomUUID()}`, role: "assistant", content: `Saved “${quiz.title}” with ${quiz.questions.length} source-grounded questions.`, createdAt: Date.now() });
        notify("Quiz saved", "success");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  async function saveLastAnswer() {
    const last = [...conversation.messages].reverse().find((message) => message.role === "assistant");
    if (!last) return;
    const now = Date.now();
    await putNote({
      id: `note_${crypto.randomUUID()}`,
      documentId: doc?.id,
      title: `AI answer · ${new Date(now).toLocaleDateString()}`,
      content: last.content,
      sourceQuote: last.citations?.[0]?.snippet,
      page: last.citations?.[0]?.page,
      type: "ai",
      tags: ["ai", "chat"],
      createdAt: now,
      updatedAt: now,
    });
    notify("Answer saved to Smart Notes", "success");
  }

  async function copyLastAnswer() {
    const last = [...conversation.messages].reverse().find((message) => message.role === "assistant");
    if (!last) return;
    try {
      await navigator.clipboard.writeText(last.content);
      notify("Answer copied", "success");
    } catch {
      notify("Clipboard access is blocked", "error");
    }
  }

  const indexedDoc = ragStatus?.documents.find((item) => item.sourceDocumentId === doc?.id);
  const isIndexed = Boolean(indexedDoc);
  const ragMode = preferences.aiMode === "rag";

  return (
    <div className="mx-auto grid h-full max-w-7xl gap-4 p-4 md:grid-cols-[240px_1fr] md:p-6">
      <aside className="panel hidden min-h-0 flex-col md:flex">
        <div className="border-b p-3" style={{ borderColor: "var(--line)" }}>
          <Button variant="primary" className="w-full" onClick={() => setConversation(newConversation(doc?.id))}><Plus size={15} /> New chat</Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          <h2 className="px-2 py-1 text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>Saved chats</h2>
          {(conversations ?? []).length === 0 ? <p className="px-2 py-3 text-xs" style={{ color: "var(--muted)" }}>No saved chats yet.</p> : (
            [...(conversations ?? [])].sort((a, b) => b.updatedAt - a.updatedAt).map((item) => (
              <button key={item.id} onClick={() => setConversation(item)} className="mb-1 block w-full truncate rounded-lg p-2 text-left text-sm hover:bg-[var(--surface-3)]">
                {item.title || "Untitled chat"}
              </button>
            ))
          )}
        </div>
        <div className="border-t p-3 text-xs" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
          <div className="font-semibold" style={{ color: "var(--text)" }}>{assistant.providerLabel}</div>
          <p className="mt-1">Chat history stays in IndexedDB. RAG passages are indexed in Neon only when you choose “Index for AI”.</p>
        </div>
      </aside>

      <main className="panel flex min-h-0 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3" style={{ borderColor: "var(--line)" }}>
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 font-semibold"><Sparkles size={18} className="text-counsel-glow" /> Grounded AI</h1>
            <p className="truncate text-xs" style={{ color: "var(--muted)" }}>
              {doc ? `${doc.title} · ${chunks.length} source passages` : "No document open"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="ember">{assistant.mode}</Badge>
            {ragMode && (
              <>
                <Badge tone={isIndexed ? "good" : "warn"}>{isIndexed ? `${indexedDoc?.chunkCount} chunks indexed` : "Not indexed"}</Badge>
                {ragStatus && !ragStatus.authenticated && (
                  <Button className="px-2 py-1 text-xs" onClick={() => setView("settings")}>Connect sync</Button>
                )}
                <Button className="px-2 py-1 text-xs" onClick={() => void handleIndex()} disabled={indexing || !doc || !chunks.length || !ragStatus?.authenticated}>
                  <Database size={13} /> {indexing ? "Indexing…" : isIndexed ? "Re-index" : "Index for AI"}
                </Button>
              </>
            )}
            <label className="flex items-center gap-1 text-xs">
              <input type="checkbox" checked={preferences.strictDocumentOnly} onChange={(event) => void updatePreferences({ strictDocumentOnly: event.target.checked })} />
              Document only
            </label>
            <Button className="px-2 py-1 text-xs md:hidden" onClick={() => setConversation(newConversation(doc?.id))} aria-label="New chat"><Plus size={14} /></Button>
          </div>
        </header>

        {ragMode && ragStatus && !ragStatus.configured && (
          <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2 text-xs" style={{ borderColor: "var(--line)", background: "var(--surface-2)", color: "var(--muted)" }}>
            <ShieldAlert size={14} className="text-counsel-warn" />
            <span className="flex-1">External providers are not configured. Add API keys and a system prompt in Admin Studio before querying.</span>
            <Button className="px-2 py-1 text-xs" onClick={() => window.open("/admin.html", "_blank", "noopener,noreferrer")}>Open Admin Studio</Button>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5 border-b px-3 py-2" style={{ borderColor: "var(--line)" }}>
          <Button className="px-2 py-1 text-xs" onClick={() => void runAction("summary")} disabled={busy}><BookOpen size={13} /> Summary</Button>
          <Button className="px-2 py-1 text-xs" onClick={() => void runAction("notes")} disabled={busy}><NotebookPen size={13} /> Notes</Button>
          <Button className="px-2 py-1 text-xs" onClick={() => void runAction("flashcards")} disabled={busy}><FileQuestion size={13} /> Flashcards</Button>
          <Button className="px-2 py-1 text-xs" onClick={() => void runAction("quiz")} disabled={busy}><ListChecks size={13} /> Quiz</Button>
          <Button className="ml-auto px-2 py-1 text-xs" onClick={() => void copyLastAnswer()} aria-label="Copy last answer"><Copy size={13} /></Button>
          <Button className="px-2 py-1 text-xs" onClick={() => void saveLastAnswer()}>Save answer</Button>
          <Button className="px-2 py-1 text-xs" variant="ghost" onClick={() => setConversation(newConversation(doc?.id))} aria-label="Clear chat"><Trash2 size={13} /></Button>
        </div>

        <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
          {conversation.messages.length === 0 ? (
            <EmptyState
              icon="✨"
              title="Ask only what the document can support"
              hint="Answers use [sN] citations mapped to exact source passages. In Neon RAG mode, connect a sync session, index the document, and configure provider keys in Admin Studio first."
              action={!doc ? <Button onClick={() => setView("library")}>Open a document</Button> : <Button variant="primary" onClick={() => void runAction("summary")}>Summarize this document</Button>}
            />
          ) : conversation.messages.map((message) => (
            <article key={message.id} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[92%] rounded-xl px-4 py-3 text-sm leading-relaxed ${message.role === "user" ? "bg-counsel-ember/20 border border-counsel-ember/40" : "border"}`} style={message.role === "assistant" ? { background: "var(--surface-2)", borderColor: "var(--line)" } : undefined}>
                <div className="whitespace-pre-wrap">{message.content}</div>
                {message.citations && message.citations.length > 0 && (
                  <div className="mt-3 space-y-1 border-t pt-2 text-xs" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
                    <div className="font-semibold" style={{ color: "var(--text)" }}>Sources</div>
                    {message.citations.map((citation, index) => (
                      <div key={index}>{citation.title ? `${citation.title} · ` : ""}{citation.page ? `p.${citation.page}` : citation.chapter ?? `Source ${index + 1}`}: “{citation.snippet}”</div>
                    ))}
                  </div>
                )}
              </div>
            </article>
          ))}
          {busy && <Spinner label="Thinking with indexed passages…" />}
          {error && <p className="text-sm text-counsel-bad" role="alert">{error}</p>}
        </div>

        <form className="flex items-end gap-2 border-t p-3" style={{ borderColor: "var(--line)" }} onSubmit={(event) => { event.preventDefault(); void send(); }}>
          <label className="flex-1">
            <span className="sr-only">Ask about the document</span>
            <textarea
              className="input min-h-[44px] resize-y"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void send();
                }
              }}
              placeholder={preferences.strictDocumentOnly ? "Ask a document-grounded question…" : "Ask a question (general knowledge will be labelled)…"}
              rows={2}
            />
          </label>
          <Button variant="primary" type="submit" disabled={busy || !input.trim()} aria-label="Send question"><Send size={16} /></Button>
        </form>
        <p className="px-3 pb-2 text-[11px]" style={{ color: "var(--muted)" }}>
          <Brain size={11} className="mr-1 inline" /> Provider keys are entered in Admin Studio, encrypted in Neon, and never shipped to the browser. Switch to Local extractive tools in Settings for offline use.
        </p>
      </main>
    </div>
  );
}
