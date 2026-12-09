import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  ListTree,
  Search,
  Bookmark as BookmarkIcon,
  Highlighter,
  StickyNote,
  Volume2,
  BookMarked,
  BrainCircuit,
  Sparkles,
  BookText,
  X,
} from "lucide-react";
import { db } from "@/lib/db/schema";
import { session } from "@/lib/docSession";
import { useApp } from "@/store/appStore";
import { buildProvider } from "@/lib/tts/getProvider";
import { buildNarrationChunks } from "@/lib/text/chunker";
import { NarrationEngine } from "@/lib/tts/engine";
import { lookupWord, type DictResult } from "@/lib/dict";
import { addAnnotation, addBookmark, getBlob, listAnnotations, listBookmarks } from "@/lib/db/localStore";
import { Button, Spinner, EmptyState, Badge } from "@/components/ui";
import type { Annotation, Bookmark, StoredDocument } from "@/types";

type Tab = "contents" | "search" | "notes" | "text";

export function ReaderView() {
  const activeDocId = useApp((s) => s.activeDocId);
  const doc = useLiveQuery(() => (activeDocId ? db.documents.get(activeDocId) : undefined), [activeDocId]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("contents");
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState(1.2);
  const [pageText, setPageText] = useState("");
  const [search, setSearch] = useState("");
  const [hits, setHits] = useState<{ page: number; snippet: string }[]>([]);
  const [selection, setSelection] = useState("");
  const [selRect, setSelRect] = useState<{ x: number; y: number } | null>(null);
  const [dict, setDict] = useState<DictResult | null>(null);
  const [playing, setPlaying] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<NarrationEngine | null>(null);

  const annotations = useLiveQuery(() => (activeDocId ? listAnnotations(activeDocId) : []), [activeDocId], [] as Annotation[]);
  const bookmarks = useLiveQuery(() => (activeDocId ? listBookmarks(activeDocId) : []), [activeDocId], [] as Bookmark[]);

  // Open the document in the session when it becomes active.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    if (!doc) return;
    (async () => {
      try {
        await session.open(doc);
        if (cancelled) return;
        if (session.reader && doc.format === "pdf") {
          const total = doc.totalPages ?? 1;
          const start = doc.readingProgressPct > 0 ? Math.round((doc.readingProgressPct / 100) * total) : 1;
          setPage(Math.max(1, Math.min(total, start)));
        }
        setLoading(false);
      } catch (e) {
        setError((e as Error).message);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc]);

  const totalPages = doc?.totalPages ?? 1;

  const renderPage = useCallback(async () => {
    if (!session.reader || !canvasRef.current || doc?.format !== "pdf") return;
    try {
      await session.reader.renderPage(canvasRef.current, page, scale);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [page, scale, doc]);

  useEffect(() => {
    void renderPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, scale, loading]);

  const loadPageText = useCallback(async () => {
    if (doc?.format === "pdf" && session.reader) {
      setPageText(await session.reader.getPageText(page));
    } else if (doc && doc.blobKey) {
      const blob = await getBlob(doc.blobKey);
      if (blob) setPageText(await blob.text());
    }
  }, [page, doc]);

  useEffect(() => {
    void loadPageText();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, doc]);

  // Persist reading progress when page changes.
  useEffect(() => {
    if (!doc || doc.format !== "pdf") return;
    const pct = Math.min(100, Math.round((page / totalPages) * 100));
    void db.documents.update(doc.id, { readingProgressPct: pct, lastOpenedAt: Date.now(), lastLocation: { page } });
  }, [page, doc, totalPages]);

  function onSelect(text: string, rect: { x: number; y: number }) {
    if (!text.trim()) {
      setSelection("");
      setSelRect(null);
      return;
    }
    setSelection(text.trim());
    setSelRect(rect);
  }

  async function readAloud(text: string) {
    const tts = useApp.getState().tts;
    const provider = buildProvider(tts.provider);
    setPlaying(true);
    try {
      if (provider.needsWarmup && provider.warmup) await provider.warmup();
      const engine = new NarrationEngine();
      engine.setProvider(provider);
      engineRef.current = engine;
      const chunks = buildNarrationChunks(text, { maxChars: 300 });
      await engine.prepare(chunks, { voice: tts.voiceId, speed: tts.speed });
      await engine.play();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPlaying(false);
    }
  }

  async function defineSelection() {
    if (!selection) return;
    const word = selection.split(/\s+/)[0];
    setDict(await lookupWord(word));
  }

  async function addHighlight() {
    if (!doc || !selection) return;
    await addAnnotation({
      docId: doc.id,
      page,
      quote: selection,
      type: "highlight",
      color: "#ff6a1a",
      anchorContext: pageText.slice(Math.max(0, pageText.indexOf(selection) - 60), pageText.indexOf(selection) + selection.length + 60),
    });
    setSelection("");
    setSelRect(null);
  }

  async function addNote() {
    if (!doc || !selection) return;
    const note = prompt("Note for this selection:");
    if (note === null) return;
    await addAnnotation({ docId: doc.id, page, quote: selection, type: "note", color: "#36d399", note, anchorContext: selection });
    setSelection("");
    setSelRect(null);
  }

  async function addBookmarkHere() {
    if (!doc) return;
    await addBookmark({ docId: doc.id, page, title: doc.title, selectedText: pageText.slice(0, 80), color: "#ff6a1a" });
  }

  async function doSearch() {
    if (!session.reader || !search) return;
    setHits(await session.reader.search(search));
    setTab("search");
  }

  if (!doc) {
    return <EmptyState title="No document open" hint="Open a document from your Library." />;
  }

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <header className="flex items-center gap-2 px-4 py-2 border-b border-counsel-line bg-counsel-abyss/60">
        <div className="flex items-center gap-1">
          <Button variant="ghost" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}>
            <ChevronLeft size={16} />
          </Button>
          <input
            className="input w-16 text-center"
            value={page}
            onChange={(e) => setPage(Math.max(1, Math.min(totalPages, Number(e.target.value) || 1)))}
          />
          <span className="text-xs text-counsel-muted">/ {totalPages}</span>
          <Button variant="ghost" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages}>
            <ChevronRight size={16} />
          </Button>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" onClick={() => setScale((s) => Math.max(0.5, s - 0.2))}>
            <ZoomOut size={16} />
          </Button>
          <span className="text-xs text-counsel-muted w-10 text-center">{Math.round(scale * 100)}%</span>
          <Button variant="ghost" onClick={() => setScale((s) => Math.min(3, s + 0.2))}>
            <ZoomIn size={16} />
          </Button>
        </div>
        <div className="flex-1" />
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-2.5 text-counsel-muted" />
          <input
            className="input pl-8 w-48"
            placeholder="Search in document"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && doSearch()}
          />
        </div>
        <Button variant="ghost" onClick={() => setTab(tab === "contents" ? "text" : "contents")} title="Contents">
          <ListTree size={16} />
        </Button>
        <Button variant="ghost" onClick={addBookmarkHere} title="Bookmark page">
          <BookmarkIcon size={16} />
        </Button>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Reading surface */}
        <div className="flex-1 min-w-0 overflow-auto bg-counsel-void p-6 flex justify-center" onMouseUp={trackSelection}>
          {loading ? (
            <Spinner label="Opening document…" />
          ) : error ? (
            <div className="panel p-4 text-counsel-bad text-sm">{error}</div>
          ) : doc.format === "pdf" ? (
            <canvas ref={canvasRef} className="rounded-lg shadow-panel bg-white" />
          ) : (
            <SelectableText text={pageText || "No text available."} onSelect={onSelect} />
          )}
        </div>

        {/* Context panel */}
        <aside className="w-80 shrink-0 border-l border-counsel-line bg-counsel-abyss/50 flex flex-col">
          <div className="flex border-b border-counsel-line text-xs">
            {(["contents", "search", "notes", "text"] as Tab[]).map((t) => (
              <button
                key={t}
                className={`flex-1 py-2 capitalize ${tab === t ? "text-counsel-ember border-b-2 border-counsel-ember" : "text-counsel-muted"}`}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {tab === "contents" && <ContentsTab />}
            {tab === "search" && (
              <div className="space-y-2">
                <Button variant="primary" className="w-full" onClick={doSearch}>
                  <Search size={14} /> Search
                </Button>
                {hits.map((h, i) => (
                  <button key={i} className="block w-full text-left card p-2 hover:border-counsel-ember/50" onClick={() => setPage(h.page)}>
                    <Badge>p.{h.page}</Badge>
                    <p className="text-xs text-counsel-ash mt-1">{h.snippet}</p>
                  </button>
                ))}
                {search && hits.length === 0 && <p className="text-xs text-counsel-muted">No matches.</p>}
              </div>
            )}
            {tab === "notes" && (
              <NotesTab
                bookmarks={bookmarks}
                annotations={annotations}
                onJump={(p) => setPage(p)}
                onDeleteBookmark={(id) => db.bookmarks.delete(id)}
                onDeleteAnnotation={(id) => db.annotations.delete(id)}
              />
            )}
            {tab === "text" && doc.format === "pdf" && (
              <SelectableText text={pageText || "Loading page text…"} onSelect={onSelect} />
            )}
          </div>
        </aside>
      </div>

      {/* Floating selection menu */}
      {selection && selRect && (
        <FloatingMenu
          x={selRect.x}
          y={selRect.y}
          onHighlight={addHighlight}
          onNote={addNote}
          onDefine={defineSelection}
          onRead={() => readAloud(selection)}
          onFlashcard={async () => {
            if (!doc) return;
            await db.flashcards.add({
              id: `fc_${Date.now()}`, docId: doc.id, front: selection, back: "",
              type: "basic", tags: [], createdAt: Date.now(), updatedAt: Date.now(),
            });
            setSelection(""); setSelRect(null);
            useApp.getState().setView("study");
          }}
          onExplain={() => {
            useApp.getState().setAiSeed(`Explain this passage:\n\n"${selection}"`);
            useApp.getState().setView("ai");
          }}
          playing={playing}
        />
      )}

      {dict && (
        <div className="fixed bottom-4 right-4 w-80 panel p-3 z-40 animate-rise">
          <div className="flex items-center justify-between">
            <h4 className="font-semibold capitalize">{dict.word}</h4>
            <button onClick={() => setDict(null)} className="text-counsel-muted"><X size={14} /></button>
          </div>
          {dict.phonetic && <p className="text-xs text-counsel-muted">/{dict.phonetic}/</p>}
          <ul className="mt-2 space-y-1 text-sm">
            {dict.definitions.map((d, i) => (
              <li key={i}>
                <span className="text-counsel-ember text-xs italic">{d.partOfSpeech}</span> {d.meaning}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );

  function trackSelection(e: React.MouseEvent) {
    const text = window.getSelection()?.toString() ?? "";
    if (text.trim()) {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      onSelect(text, { x: e.clientX - rect.left, y: e.clientY - rect.top });
    }
  }

  function ContentsTab() {
    const outline = session.outline;
    if (doc?.format !== "pdf") {
      return <p className="text-xs text-counsel-muted">Table of contents is available for PDF files.</p>;
    }
    if (outline.length === 0) return <p className="text-xs text-counsel-muted">No outline found in this PDF.</p>;
    return (
      <div className="space-y-1">
        {outline.map((o, i) => (
          <button
            key={i}
            className="block w-full text-left text-sm hover:text-counsel-ember"
            style={{ paddingLeft: o.depth * 12 }}
            onClick={() => o.page && setPage(o.page)}
          >
            {o.title} {o.page ? <span className="text-counsel-muted">· p.{o.page}</span> : null}
          </button>
        ))}
      </div>
    );
  }
}

// --- sub-components -------------------------------------------------------

function SelectableText({
  text,
  onSelect,
}: {
  text: string;
  onSelect: (t: string, rect: { x: number; y: number }) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className="reader-prose max-w-2xl mx-auto whitespace-pre-wrap select-text text-[15px]"
      onMouseUp={(e) => {
        const t = window.getSelection()?.toString() ?? "";
        if (t.trim() && ref.current) {
          const r = ref.current.getBoundingClientRect();
          onSelect(t, { x: e.clientX - r.left, y: e.clientY - r.top });
        }
      }}
    >
      {text}
    </div>
  );
}

function FloatingMenu({
  x,
  y,
  onHighlight,
  onNote,
  onDefine,
  onRead,
  onFlashcard,
  onExplain,
  playing,
}: {
  x: number;
  y: number;
  onHighlight: () => void;
  onNote: () => void;
  onDefine: () => void;
  onRead: () => void;
  onFlashcard: () => void;
  onExplain: () => void;
  playing: boolean;
}) {
  return (
    <div
      className="absolute z-50 panel flex gap-1 p-1 animate-rise"
      style={{ left: Math.max(8, x), top: Math.max(8, y + 8) }}
    >
      <IconBtn title="Highlight" onClick={onHighlight}><Highlighter size={15} /></IconBtn>
      <IconBtn title="Note" onClick={onNote}><StickyNote size={15} /></IconBtn>
      <IconBtn title="Define" onClick={onDefine}><BookText size={15} /></IconBtn>
      <IconBtn title="Read aloud" onClick={onRead}>{playing ? <Volume2 size={15} className="animate-emberpulse" /> : <Volume2 size={15} />}</IconBtn>
      <IconBtn title="Flashcard" onClick={onFlashcard}><BookMarked size={15} /></IconBtn>
      <IconBtn title="Explain with AI" onClick={onExplain}><BrainCircuit size={15} /></IconBtn>
    </div>
  );
}

function IconBtn({ children, onClick, title }: { children: React.ReactNode; onClick: () => void; title: string }) {
  return (
    <button className="btn-ghost p-1.5 rounded hover:text-counsel-ember" onClick={onClick} title={title}>
      {children}
    </button>
  );
}

function NotesTab({
  bookmarks,
  annotations,
  onJump,
  onDeleteBookmark,
  onDeleteAnnotation,
}: {
  bookmarks: Bookmark[];
  annotations: Annotation[];
  onJump: (p: number) => void;
  onDeleteBookmark: (id: string) => void;
  onDeleteAnnotation: (id: string) => void;
}) {
  return (
    <div className="space-y-4">
      <section>
        <h4 className="label flex items-center gap-1"><BookmarkIcon size={13} /> Bookmarks ({bookmarks.length})</h4>
        {bookmarks.map((b) => (
          <div key={b.id} className="card p-2 mt-1 flex items-center justify-between gap-2">
            <button className="text-left text-sm hover:text-counsel-ember" onClick={() => b.page && onJump(b.page)}>
              <span className="text-counsel-muted text-xs">p.{b.page}</span> {b.title}
            </button>
            <button className="text-counsel-muted hover:text-counsel-bad" onClick={() => onDeleteBookmark(b.id)}><X size={13} /></button>
          </div>
        ))}
      </section>
      <section>
        <h4 className="label flex items-center gap-1"><Highlighter size={13} /> Highlights & Notes ({annotations.length})</h4>
        {annotations.map((a) => (
          <div key={a.id} className="card p-2 mt-1">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm text-counsel-ash">{a.quote.slice(0, 120)}</p>
              <button className="text-counsel-muted hover:text-counsel-bad shrink-0" onClick={() => onDeleteAnnotation(a.id)}><X size={13} /></button>
            </div>
            {a.note && <p className="text-xs text-counsel-good mt-1">{a.note}</p>}
          </div>
        ))}
      </section>
    </div>
  );
}
