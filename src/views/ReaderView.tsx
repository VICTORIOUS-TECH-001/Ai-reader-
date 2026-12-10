import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileQuestion,
  Columns2,
  Highlighter,
  List,
  Minus,
  Moon,
  Play,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Sun,
  Underline,
  Volume2,
  X,
  Zap,
  Type,
  Download,
  Cloud,
  Globe,
} from "lucide-react";
import { Badge, Button, Modal, Spinner } from "@/components/ui";
import { saveWord } from "@/lib/dict";
import { session } from "@/lib/docSession";
import {
  listAnnotations,
  listBookmarks,
  putAnnotation,
  putBookmark,
  putDocument,
  putFlashcard,
  deleteBookmark,
} from "@/lib/db/localStore";
import { renderPDFPage } from "@/lib/pdf/pdfEngine";
import { lookupWord } from "@/lib/dict";
import { audioEngine } from "@/lib/tts/engine";
import { getVoiceLabel, isKokoroAvailable } from "@/lib/tts/getProvider";
import { percentage } from "@/lib/format";
import { useApp } from "@/store/appStore";
import type { Annotation, BoundingBox, ReaderColorMode } from "@/types";

const HIGHLIGHT_COLOURS = ["#FB5A17", "#FFD262", "#53D39B", "#7AA7FF", "#D78BFF"];

const READER_COLOR_MODES: ReaderColorMode[] = ["day", "night", "sepia", "twilight", "console"];
const COLOR_LABELS: Record<ReaderColorMode, string> = {
  day: "Day",
  night: "Night",
  sepia: "Sepia",
  twilight: "Twilight",
  console: "Console",
};

function colorModeClass(mode: ReaderColorMode): string {
  return `reader-color-${mode}`;
}

export function ReaderView() {
  const doc = useApp((state) => state.activeDocument);
  const preferences = useApp((state) => state.preferences);
  const notify = useApp((state) => state.notify);
  const setView = useApp((state) => state.setView);
  const setAiSeed = useApp((state) => state.setAiSeed);
  const setSpeedText = useApp((state) => state.setSpeedText);
  const readAloud = useApp((state) => state.readAloud);
  const updatePreferences = useApp((state) => state.updatePreferences);

  const [page, setPage] = useState(doc?.progress.page ?? 1);
  const [scrollProgress, setScrollProgress] = useState(doc?.progress.percentage ?? 0);
  const [query, setQuery] = useState("");
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [tocOpen, setTocOpen] = useState(false);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [containerWidth, setContainerWidth] = useState(800);
  const [colour, setColour] = useState(HIGHLIGHT_COLOURS[0]);
  const [zoomMode, setZoomMode] = useState<"fit" | "actual" | "custom">("fit");
  const [zoomScale, setZoomScale] = useState(1);
  const selection = useApp((state) => state.selection);
  const setSelection = useApp((state) => state.setSelection);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const renderGeneration = useRef(0);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [defineResult, setDefineResult] = useState<{ word: string; phonetic?: string; definitions: string[]; partOfSpeech?: string; examples: string[] } | null>(null);
  const [defineLoading, setDefineLoading] = useState(false);
  const [defineError, setDefineError] = useState<string | null>(null);

  const annotations = useLiveQuery(() => (doc ? listAnnotations(doc.id) : Promise.resolve([])), [doc?.id], []);
  const bookmarks = useLiveQuery(() => (doc ? listBookmarks(doc.id) : Promise.resolve([])), [doc?.id], []);
  const isPDF = doc?.format === "pdf";
  const pageCount = isPDF ? session.pageCount : doc?.pageText?.length || 1;

  const effectiveZoom = useMemo(() => {
    if (zoomMode === "fit") return zoomScale;
    if (zoomMode === "actual") return 1;
    return Math.max(0.35, Math.min(3, zoomScale));
  }, [zoomMode, zoomScale]);

  useEffect(() => {
    setPage(doc?.progress.page ?? 1);
    setScrollProgress(doc?.progress.percentage ?? 0);
    if (preferences.pageScaling === "fit") setZoomMode("fit");
    else if (preferences.pageScaling === "actual") setZoomMode("actual");
    else setZoomMode("custom");
    if (preferences.pageScaling === "custom") setZoomScale(preferences.pageScaleCustom);
  }, [doc?.id, doc?.progress.page, doc?.progress.percentage, preferences.pageScaling, preferences.pageScaleCustom]);

  useEffect(() => {
    const element = surfaceRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => setContainerWidth(entries[0]?.contentRect.width ?? 800));
    observer.observe(element);
    return () => observer.disconnect();
  }, [doc?.id]);

  useEffect(() => {
    if (!doc || !isPDF || !canvasRef.current || !textLayerRef.current) return;
    const generation = ++renderGeneration.current;
    const controller = new AbortController();
    setRendering(true);
    setRenderError(null);
    void (async () => {
      try {
        const pdfPage = await session.page(page);
        if (!pdfPage || generation !== renderGeneration.current) return;
        const unscaled = pdfPage.getViewport({ scale: 1 });
        const fit = Math.max(0.35, Math.min(2.2, (containerWidth - 24) / unscaled.width));
        const scale = fit * effectiveZoom;
        textLayerRef.current!.replaceChildren();
        const result = await renderPDFPage(pdfPage, canvasRef.current!, textLayerRef.current!, scale, controller.signal);
        if (pageRef.current) {
          pageRef.current.style.width = `${result.viewport.width}px`;
          pageRef.current.style.height = `${result.viewport.height}px`;
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setRenderError(error instanceof Error ? error.message : String(error));
      } finally {
        if (generation === renderGeneration.current) setRendering(false);
      }
    })();
    return () => {
      controller.abort();
      renderGeneration.current += 1;
    };
  }, [doc?.id, isPDF, page, effectiveZoom, containerWidth]);

  useEffect(() => {
    const layer = textLayerRef.current;
    if (!layer) return;
    const needle = query.trim().toLowerCase();
    for (const span of Array.from(layer.querySelectorAll<HTMLElement>("span"))) {
      span.style.background = needle && span.textContent?.toLowerCase().includes(needle) ? "rgba(251,90,23,0.42)" : "";
    }
  }, [query, rendering, page]);

  const saveProgress = useCallback(
    async (nextPage: number, nextPercent: number) => {
      if (!doc) return;
      const progress = {
        page: isPDF ? nextPage : undefined,
        percentage: Math.max(doc.progress.percentage, Math.max(0, Math.min(100, nextPercent))),
        location: { page: nextPage, percentage: nextPercent },
        updatedAt: Date.now(),
      };
      await putDocument({ ...doc, progress, lastOpenedAt: Date.now() });
    },
    [doc, isPDF],
  );

  useEffect(() => {
    if (!doc) return;
    const timer = setTimeout(() => void saveProgress(page, isPDF ? (page / pageCount) * 100 : scrollProgress), 600);
    return () => clearTimeout(timer);
  }, [doc, page, pageCount, isPDF, scrollProgress, saveProgress]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.key === "Escape") {
        setSelection(null);
        setTocOpen(false);
        setBookmarksOpen(false);
        setSettingsOpen(false);
        setNoteDraft(null);
        setDefineResult(null);
      }
      if (event.key === "ArrowRight") setPage((value) => Math.min(pageCount, value + 1));
      if (event.key === "ArrowLeft") setPage((value) => Math.max(1, value - 1));
      if (event.key === "+" || event.key === "=") setZoomScale((value) => Math.min(3, value + 0.15));
      if (event.key === "-") setZoomScale((value) => Math.max(0.35, value - 0.15));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pageCount]);

  const searchResults = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!doc || needle.length < 2) return [];
    const pages = doc.pageText?.length ? doc.pageText : [doc.fullText ?? ""];
    return pages.flatMap((text, index) => {
      const at = text.toLowerCase().indexOf(needle);
      return at >= 0
        ? [{ page: index + 1, snippet: text.slice(Math.max(0, at - 55), at + needle.length + 90).replace(/\s+/g, " ") }]
        : [];
    }).slice(0, 20);
  }, [doc, query]);

  const currentBoxes = useMemo(
    () =>
      (annotations ?? [])
        .filter((annotation) => annotation.page === page && annotation.boundingBoxes?.length)
        .flatMap((annotation) =>
          annotation.boundingBoxes!.map((box) => ({ ...box, colour: annotation.colour, type: annotation.type })),
        ),
    [annotations, page],
  );

  function onSelect() {
    const active = window.getSelection();
    const text = active?.toString().replace(/\s+/g, " ").trim() ?? "";
    if (!text || !active?.rangeCount || !doc) {
      setSelection(null);
      return;
    }
    const rect = active.getRangeAt(0).getBoundingClientRect();
    setSelection({
      text,
      page: isPDF ? page : undefined,
      x: Math.max(8, Math.min(window.innerWidth - 220, rect.left + rect.width / 2 - 110)),
      y: Math.max(8, Math.min(window.innerHeight - 80, rect.bottom + 8)),
    });
  }

  function selectionBoxes(): BoundingBox[] {
    const active = window.getSelection();
    const pageElement = pageRef.current;
    if (!isPDF || !active?.rangeCount || !pageElement) return [];
    const bounds = pageElement.getBoundingClientRect();
    return Array.from(active.getRangeAt(0).getClientRects())
      .filter((rect) => rect.width > 1 && rect.height > 1)
      .map((rect) => ({
        x: (rect.left - bounds.left) / bounds.width,
        y: (rect.top - bounds.top) / bounds.height,
        width: rect.width / bounds.width,
        height: rect.height / bounds.height,
        page,
      }));
  }

  async function addAnnotation(type: Annotation["type"], note?: string) {
    if (!doc || !selection) return;
    const now = Date.now();
    await putAnnotation({
      id: `ann_${crypto.randomUUID()}`,
      documentId: doc.id,
      documentHash: doc.hash,
      page: isPDF ? page : undefined,
      quote: selection.text,
      boundingBoxes: selectionBoxes(),
      type,
      colour,
      note,
      anchorContext: selection.text.slice(0, 100),
      createdAt: now,
      updatedAt: now,
    });
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    notify(type === "note" ? "Note saved" : `${type} saved`, "success");
  }

  async function bookmarkPage() {
    if (!doc) return;
    await putBookmark({
      id: `bm_${crypto.randomUUID()}`,
      documentId: doc.id,
      page: isPDF ? page : undefined,
      location: { page, percentage: isPDF ? (page / pageCount) * 100 : scrollProgress },
      selectedText: selection?.text,
      title: `Page ${page} bookmark`,
      colour,
      createdAt: Date.now(),
    });
    setSelection(null);
    notify("Bookmark added", "success");
  }

  async function copySelection() {
    if (!selection) return;
    try {
      await navigator.clipboard.writeText(selection.text);
      notify("Copied to clipboard", "success");
    } catch {
      notify("Clipboard access is blocked by this browser", "error");
    }
    setSelection(null);
  }

  async function readSelection() {
    if (!doc || !selection) return;
    try {
      await audioEngine.speakText(selection.text, {
        voiceId: preferences.ttsVoice || undefined,
        speed: preferences.ttsSpeed,
      });
      notify("Speaking selection", "info");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not read selection", "error");
    }
    setSelection(null);
  }

  async function lookupDefinition() {
    if (!selection) return;
    const word = selection.text.split(/\s+/)[0] ?? "";
    if (!word) return;
    setDefineLoading(true);
    setDefineError(null);
    setDefineResult(null);
    try {
      const result = await lookupWord(word);
      setDefineResult({
        word: result.word,
        phonetic: result.phonetic,
        definitions: result.definitions,
        partOfSpeech: result.partOfSpeech,
        examples: result.examples,
      });
    } catch (cause) {
      setDefineError(cause instanceof Error ? cause.message : "Definition unavailable");
    } finally {
      setDefineLoading(false);
    }
  }

  async function selectionToFlashcard() {
    if (!doc || !selection) return;
    const now = Date.now();
    await putFlashcard({
      id: `fc_${crypto.randomUUID()}`,
      documentId: doc.id,
      front: "Complete or explain this passage",
      back: selection.text,
      sourceReference: isPDF ? `p.${page}` : doc.title,
      type: "basic",
      metadata: { sourceQuote: selection.text },
      createdAt: now,
      updatedAt: now,
    });
    notify("Added to flashcards", "success");
    setSelection(null);
  }

  async function saveWordFromDefine() {
    if (!defineResult || !selection) return;
    const word = defineResult.word.trim();
    if (!word) return;
    await saveWord(word, { ...defineResult, source: "dictionary" }, {
      documentId: doc?.id,
      page: isPDF ? page : undefined,
      context: selection.text,
    });
    notify("Saved to vocabulary: " + word, "success");
  }

  const toc = session.outline.length ? session.outline : (doc?.toc ?? []);
  const themeClass = {
    dark: "reader-theme-dark",
    light: "reader-theme-light",
    sepia: "reader-theme-sepia",
    contrast: "reader-theme-contrast",
  }[preferences.readerTheme] ?? "reader-theme-dark";
  const fontFamily =
    preferences.fontFamily === "sans"
      ? "Inter, system-ui, sans-serif"
      : preferences.fontFamily === "dyslexic"
        ? "Verdana, Tahoma, sans-serif"
        : "Charter, Georgia, Cambria, serif";
  const margin = preferences.margins === "narrow" ? "1rem" : preferences.margins === "wide" ? "5rem" : "2.5rem";

  const voiceLabel = getVoiceLabel(preferences.ttsMode, preferences.ttsVoice);
  const kokoroAvailable = isKokoroAvailable();

  const scrollDirection = preferences.textDirection === "rtl" ? "rtl" : "ltr";

  return (
    <div className="flex h-full flex-col">
      <div className="reader-toolbar flex flex-wrap items-center gap-1 border-b px-2 py-2 md:px-4" style={{ borderColor: "var(--line)" }}>
        <Button variant="ghost" className="px-2" onClick={() => setSettingsOpen(true)} aria-label="Reader settings">
          <Settings2 size={16} />
          <span className="hidden sm:inline">Reader</span>
        </Button>
        <Button variant="ghost" className="px-2" onClick={() => setTocOpen(true)} aria-label="Table of contents"><List size={16} /></Button>
        <Button variant="ghost" className="px-2" onClick={() => setBookmarksOpen(true)} aria-label="Bookmarks"><BookmarkPlus size={16} /></Button>
        <div className="mx-1 hidden h-6 w-px bg-[var(--line)] sm:block" />
        <Button variant="ghost" className="px-2" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1} aria-label="Previous page"><ChevronLeft size={16} /></Button>
        <span className="min-w-[5.5rem] text-center text-sm tabular-nums" aria-live="polite">
          {isPDF ? `${page} / ${pageCount}` : `${Math.round(scrollProgress)}%`}
        </span>
        <Button variant="ghost" className="px-2" onClick={() => setPage((value) => Math.min(pageCount, value + 1))} disabled={page >= pageCount} aria-label="Next page"><ChevronRight size={16} /></Button>
        {isPDF && zoomMode !== "fit" && (
          <>
            <Button variant="ghost" className="px-2" onClick={() => setZoomScale((value) => Math.max(0.35, value - 0.15))} aria-label="Zoom out"><Minus size={16} /></Button>
            <span className="w-10 text-center text-xs tabular-nums">{Math.round(effectiveZoom * 100)}%</span>
            <Button variant="ghost" className="px-2" onClick={() => setZoomScale((value) => Math.min(3, value + 0.15))} aria-label="Zoom in"><Plus size={16} /></Button>
          </>
        )}
        <label className="relative ml-auto min-w-[9rem] flex-1 sm:max-w-xs">
          <span className="sr-only">Search in document</span>
          <Search size={15} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 opacity-60" />
          <input className="input py-1.5 pl-8 text-xs" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find in document" />
        </label>
        <Button className="px-2 py-1.5 text-xs" onClick={() => void readAloud(doc!, { fromPage: isPDF ? page : undefined })}><Volume2 size={15} /><span className="hidden sm:inline">Read aloud</span></Button>
        <Button className="px-2 py-1.5 text-xs" onClick={() => { setSpeedText(doc!.fullText ?? session.fullText); setView("speed"); }}><Zap size={15} /><span className="hidden sm:inline">Speed</span></Button>
      </div>

      {query.trim().length >= 2 && (
        <div className="border-b px-4 py-2 text-xs" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
          {searchResults.length ? (
            <div className="flex max-h-24 flex-wrap gap-2 overflow-y-auto">
              {searchResults.map((result) => (
                <button key={`${result.page}-${result.snippet.slice(0, 10)}`} className="chip hover:border-[var(--accent)]" onClick={() => setPage(result.page)}>
                  p.{result.page}: “{result.snippet}”
                </button>
              ))}
            </div>
          ) : (
            "No matches in extracted text. Scanned PDFs need OCR, which is not bundled."
          )}
        </div>
      )}

      <div ref={scrollRef} className="flex-1 overflow-y-auto" onScroll={(event) => {
        if (isPDF) return;
        const element = event.currentTarget;
        const value = element.scrollHeight > element.clientHeight ? (element.scrollTop / (element.scrollHeight - element.clientHeight)) * 100 : 100;
        setScrollProgress(Math.min(100, value));
      }}>
        <div ref={surfaceRef} className={`reader-surface ${themeClass} min-h-full w-full ${colorModeClass(preferences.readerColorMode)} ${preferences.twoPageLandscape ? "reader-two-page" : ""} ${preferences.singleColumn ? "reader-single-column" : ""}`} onMouseUp={onSelect} onTouchEnd={onSelect}>
          {isPDF ? (
            <div className="flex min-h-full justify-center p-3 md:p-6">
              <div ref={pageRef} className="pdf-page" style={{ width: "100%", maxWidth: "100%" }}>
                <canvas ref={canvasRef} aria-label={`Page ${page} of ${doc.title}`} />
                <div ref={textLayerRef} className="textLayer" aria-label="Selectable PDF text" />
                <div className="annotation-layer" data-theme={preferences.readerTheme} aria-hidden="true">
                  {currentBoxes.map((box, index) => (
                    <div
                      key={index}
                      className="annotation-box"
                      style={{
                        left: `${box.x * 100}%`,
                        top: `${box.y * 100}%`,
                        width: `${box.width * 100}%`,
                        height: `${box.height * 100}%`,
                        background: box.type === "underline" ? "transparent" : box.colour,
                        borderBottom: box.type === "underline" ? `2px solid ${box.colour}` : undefined,
                      }}
                    />
                  ))}
                </div>
                {rendering && <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/10"><Spinner label="Rendering page" /></div>}
                {renderError && <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/70 p-6 text-center text-sm text-white"><p>{renderError}</p><Button onClick={() => setZoomScale(1)}>Reset zoom</Button></div>}
              </div>
            </div>
          ) : (
            <article
              className="reader-prose mx-auto"
              dir={scrollDirection}
              style={{
                fontFamily,
                fontSize: `${preferences.fontSize}px`,
                lineHeight: preferences.lineHeight,
                maxWidth: preferences.singleColumn ? "65ch" : "52rem",
                padding: `2.5rem ${margin} 8rem`,
              }}
            >
              <h1 className="mb-6 text-3xl font-semibold">{doc!.title}</h1>
              {(doc!.metadata.author as string) && <p className="mb-8 text-sm" style={{ color: "var(--reader-muted)" }}>{(doc!.metadata.author as string)}</p>}
              {(doc!.pageText?.length ? doc!.pageText : [doc!.fullText ?? "No extracted text available."]).map((pageText, pageIndex) => (
                <section key={pageIndex} data-page={pageIndex + 1} className="mb-8">
                  {pageText.split(/\n{2,}/).map((paragraph, paragraphIndex) => (
                    <p key={paragraphIndex} className="mb-4">{highlightText(paragraph, query)}</p>
                  ))}
                </section>
              ))}
            </article>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 border-t px-4 py-2 text-xs" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
        <span className="truncate">{doc!.title}</span>
        <div className="flex items-center gap-3">
          <span>{percentage(isPDF ? (page / pageCount) * 100 : scrollProgress)} read</span>
          <span className="ml-1"><Badge>{(annotations ?? []).length} annotations</Badge></span>
        </div>
      </div>

      {selection && (
        <div
          className="selection-menu"
          role="toolbar"
          aria-label="Selected text actions"
          style={{ left: selection.x ?? 12, top: selection.y ?? 12 }}
        >
          <Button className="px-2 py-1 text-xs" onClick={() => void addAnnotation("highlight")}><Highlighter size={13} /> Highlight</Button>
          <Button className="px-2 py-1 text-xs" onClick={() => void addAnnotation("underline")}><Underline size={13} /> Underline</Button>
          <Button className="px-2 py-1 text-xs" onClick={() => setNoteDraft(selection.text)}>Note</Button>
          <Button className="px-2 py-1 text-xs" onClick={() => void bookmarkPage()}>Bookmark</Button>
          <Button className="px-2 py-1 text-xs" onClick={() => void lookupDefinition()}><FileQuestion size={13} /> Define</Button>
          <Button className="px-2 py-1 text-xs" onClick={() => void selectionToFlashcard()}><FileQuestion size={13} /> Card</Button>
          <Button className="px-2 py-1 text-xs" onClick={() => void readSelection()}>
            <Play size={13} /> Speak
            {kokoroAvailable && <span className="ml-1"><Badge tone="good">Kokoro</Badge></span>}
            {!kokoroAvailable && <span className="ml-1"><Badge>Browser</Badge></span>}
            {voiceLabel && <span className="ml-1 text-xs" style={{ color: "var(--muted)" }}>{voiceLabel}</span>}
          </Button>
          <Button className="px-2 py-1 text-xs" onClick={() => { setSpeedText(selection.text); setView("speed"); setSelection(null); }}><Zap size={13} /> RSVP</Button>
          <Button className="px-2 py-1 text-xs" onClick={() => { setAiSeed(selection.text); setView("ai"); setSelection(null); }}><Sparkles size={13} /> Ask AI</Button>
          <Button className="px-2 py-1 text-xs" onClick={() => void copySelection()}><Copy size={13} /> Copy</Button>
          <Button className="px-2 py-1 text-xs" variant="ghost" onClick={() => setSelection(null)} aria-label="Close selection menu"><X size={13} /></Button>
          <div className="flex w-full items-center gap-1 border-t pt-1" style={{ borderColor: "var(--line)" }}>
            <span className="mr-1 text-[10px] uppercase" style={{ color: "var(--muted)" }}>Colour</span>
            {HIGHLIGHT_COLOURS.map((value) => (
              <button
                key={value}
                className="h-4 w-4 rounded-full border"
                style={{ background: value, outline: colour === value ? "2px solid var(--text)" : "none" }}
                onClick={() => setColour(value)}
                aria-label={`Use ${value} highlight`}
              />
            ))}
          </div>
        </div>
      )}

      <Modal
        open={noteDraft !== null}
        title="Annotation note"
        description={`“${noteDraft?.slice(0, 120) ?? ""}”`}
        onClose={() => setNoteDraft(null)}
        width="sm"
        footer={
          <>
            <Button onClick={() => setNoteDraft(null)}>Cancel</Button>
            <Button variant="primary" onClick={() => void addAnnotation("note", noteDraft ?? "").then(() => setNoteDraft(null))}>Save note</Button>
          </>
        }
      >
        <textarea
          className="input min-h-32"
          value={noteDraft ?? ""}
          onChange={(event) => setNoteDraft(event.target.value)}
          placeholder="Write a note tied to this exact passage"
        />
        <p className="mt-2 text-xs" style={{ color: "var(--muted)" }}>The note is saved against this passage and will appear in your annotations list.</p>
      </Modal>

      <Modal
        open={defineResult !== null || defineLoading || defineError !== null}
        title="Definition"
        onClose={() => { setDefineResult(null); setDefineLoading(false); setDefineError(null); }}
        width="sm"
        footer={
          defineResult ? (
            <>
              <Button variant="ghost" onClick={() => setDefineResult(null)}>Close</Button>
              <Button variant="primary" onClick={() => void saveWordFromDefine()}>Save to vocabulary</Button>
            </>
          ) : (
            <Button variant="ghost" onClick={() => { setDefineResult(null); setDefineLoading(false); setDefineError(null); }}>Close</Button>
          )
        }
      >
        {defineLoading && <div className="flex items-center justify-center py-6"><Spinner label="Looking up definition…" /></div>}
        {defineError && (
          <div className="py-2">
            <p className="text-sm text-counsel-bad">{defineError}</p>
            <p className="mt-2 text-xs" style={{ color: "var(--muted)" }}>You can still save the word manually from the Dictionary view.</p>
          </div>
        )}
        {defineResult && (
          <div className="rounded-lg border p-4" style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-semibold">{defineResult.word}</h2>
              {defineResult.phonetic && <span className="text-sm" style={{ color: "var(--muted)" }}>{defineResult.phonetic}</span>}
              {defineResult.partOfSpeech && <Badge>{defineResult.partOfSpeech}</Badge>}
            </div>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
              {defineResult.definitions.map((definition, index) => <li key={index}>{definition}</li>)}
            </ol>
            {defineResult.examples.length > 0 && <p className="mt-3 text-xs" style={{ color: "var(--muted)" }}>Example: “{defineResult.examples[0]}”</p>}
          </div>
        )}
      </Modal>

      <Modal
        open={settingsOpen}
        title="Reader settings"
        onClose={() => setSettingsOpen(false)}
        width="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSettingsOpen(false)}>Close</Button>
            <Button variant="primary" onClick={() => setSettingsOpen(false)}>Done</Button>
          </>
        }
      >
        <div className="space-y-6">
          <section>
            <div className="flex items-center gap-2 mb-3"><Columns2 size={16} className="text-counsel-glow" /><h3 className="font-semibold">Colour mode</h3></div>
            <p className="text-xs mb-3" style={{ color: "var(--muted)" }}>Tone of the reader background. Changes apply to the current document.</p>
            <div className="flex flex-wrap gap-2">
              {READER_COLOR_MODES.map((mode) => (
                <button
                  key={mode}
                  className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-xs transition ${preferences.readerColorMode === mode ? "border-[var(--accent)] bg-[var(--surface-2)]" : "border-transparent hover:border-[var(--line)]"}`}
                  onClick={() => void updatePreferences({ readerColorMode: mode })}
                  aria-pressed={preferences.readerColorMode === mode}
                >
                  {mode === "day" && <Sun size={20} />}
                  {mode === "night" && <Moon size={20} />}
                  {mode === "sepia" && <Cloud size={20} />}
                  {mode === "twilight" && <Cloud size={20} />}
                  {mode === "console" && <Type size={20} />}
                  <span>{COLOR_LABELS[mode]}</span>
                </button>
              ))}
            </div>
          </section>

          <section>
            <div className="flex items-center gap-2 mb-3"><Globe size={16} className="text-counsel-glow" /><h3 className="font-semibold">Text direction</h3></div>
            <p className="text-xs mb-3" style={{ color: "var(--muted)" }}>Reading direction for the body text.</p>
            <div className="flex gap-2">
              <button
                className={`flex-1 rounded-lg border p-3 text-center transition ${preferences.textDirection === "ltr" ? "border-[var(--accent)] bg-[var(--surface-2)]" : "border-transparent hover:border-[var(--line)]"}`}
                onClick={() => void updatePreferences({ textDirection: "ltr" })}
                aria-pressed={preferences.textDirection === "ltr"}
              >
                <Type size={20} className="mx-auto mb-1" />
                <div className="font-medium">Left to right</div>
                <div className="text-xs" style={{ color: "var(--muted)" }}>LTR</div>
              </button>
              <button
                className={`flex-1 rounded-lg border p-3 text-center transition ${preferences.textDirection === "rtl" ? "border-[var(--accent)] bg-[var(--surface-2)]" : "border-transparent hover:border-[var(--line)]"}`}
                onClick={() => void updatePreferences({ textDirection: "rtl" })}
                aria-pressed={preferences.textDirection === "rtl"}
              >
                <Type size={20} className="mx-auto mb-1" style={{ transform: "scaleX(-1)" }} />
                <div className="font-medium">Right to left</div>
                <div className="text-xs" style={{ color: "var(--muted)" }}>RTL</div>
              </button>
            </div>
          </section>

          <section>
            <div className="flex items-center gap-2 mb-3"><Download size={16} className="text-counsel-glow" /><h3 className="font-semibold">Page layout</h3></div>
            <p className="text-xs mb-3" style={{ color: "var(--muted)" }}>Layout preferences for the reader surface.</p>
            <div className="space-y-2">
              <label className="flex items-center justify-between rounded-lg border p-3 cursor-pointer transition hover:border-[var(--line)]" style={{ borderColor: preferences.twoPageLandscape ? "var(--accent)" : "var(--line)" }}>
                <div>
                  <div className="font-medium">Two-page landscape</div>
                  <div className="text-xs" style={{ color: "var(--muted)" }}>Show two pages side by side when reading in landscape.</div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.twoPageLandscape}
                  onChange={(event) => void updatePreferences({ twoPageLandscape: event.target.checked })}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </label>
              <label className="flex items-center justify-between rounded-lg border p-3 cursor-pointer transition hover:border-[var(--line)]" style={{ borderColor: preferences.singleColumn ? "var(--accent)" : "var(--line)" }}>
                <div>
                  <div className="font-medium">Single column</div>
                  <div className="text-xs" style={{ color: "var(--muted)" }}>Use a single column of text with a comfortable reading width.</div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.singleColumn}
                  onChange={(event) => void updatePreferences({ singleColumn: event.target.checked })}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </label>
            </div>
          </section>

          <section>
            <div className="flex items-center gap-2 mb-3"><Columns2 size={16} className="text-counsel-glow" /><h3 className="font-semibold">Page scaling</h3></div>
            <p className="text-xs mb-3" style={{ color: "var(--muted)" }}>How pages are sized in the PDF viewer.</p>
            <div className="flex gap-2 mb-3">
              <button
                className={`flex-1 rounded-lg border p-3 text-center transition ${zoomMode === "fit" ? "border-[var(--accent)] bg-[var(--surface-2)]" : "border-transparent hover:border-[var(--line)]"}`}
                onClick={() => { setZoomMode("fit"); void updatePreferences({ pageScaling: "fit" }); }}
                aria-pressed={zoomMode === "fit"}
              >
                <Columns2 size={18} className="mx-auto mb-1" style={{ transform: "rotate(90deg)" }} />
                <div className="font-medium">Fit</div>
                <div className="text-xs" style={{ color: "var(--muted)" }}>Page fits the width</div>
              </button>
              <button
                className={`flex-1 rounded-lg border p-3 text-center transition ${zoomMode === "actual" ? "border-[var(--accent)] bg-[var(--surface-2)]" : "border-transparent hover:border-[var(--line)]"}`}
                onClick={() => { setZoomMode("actual"); void updatePreferences({ pageScaling: "actual" }); }}
                aria-pressed={zoomMode === "actual"}
              >
                <Type size={18} className="mx-auto mb-1" />
                <div className="font-medium">Actual</div>
                <div className="text-xs" style={{ color: "var(--muted)" }}>100% size</div>
              </button>
              <button
                className={`flex-1 rounded-lg border p-3 text-center transition ${zoomMode === "custom" ? "border-[var(--accent)] bg-[var(--surface-2)]" : "border-transparent hover:border-[var(--line)]"}`}
                onClick={() => { setZoomMode("custom"); void updatePreferences({ pageScaling: "custom" }); }}
                aria-pressed={zoomMode === "custom"}
              >
                <Minus size={18} className="mx-auto mb-1" />
                <div className="font-medium">Custom</div>
                <div className="text-xs" style={{ color: "var(--muted)" }}>Set manually</div>
              </button>
            </div>
            {zoomMode === "custom" && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs" style={{ color: "var(--muted)" }}>
                  <span>Zoom: {Math.round(zoomScale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.35}
                  max={3}
                  step={0.05}
                  value={zoomScale}
                  onChange={(event) => setZoomScale(Number(event.target.value))}
                  className="w-full accent-[var(--accent)]"
                />
                <div className="flex justify-between text-xs" style={{ color: "var(--muted)" }}>
                  <span>35%</span>
                  <span>300%</span>
                </div>
              </div>
            )}
          </section>
        </div>
      </Modal>

      <Modal open={tocOpen} title="Contents" onClose={() => setTocOpen(false)} width="sm">
        {toc.length ? (
          <div className="space-y-1">
            {toc.map((item, index) => (
              <button key={item.id ?? index} className="flex w-full justify-between gap-3 rounded p-2 text-left text-sm hover:bg-[var(--surface-3)]" style={{ paddingLeft: `${0.5 + (item.level ?? 0) * 1}rem` }} onClick={() => { if (item.page) setPage(item.page); setTocOpen(false); }}>
                <span>{item.title}</span>{item.page && <span style={{ color: "var(--muted)" }}>p.{item.page}</span>}
              </button>
            ))}
          </div>
        ) : <p className="text-sm" style={{ color: "var(--muted)" }}>This document has no embedded table of contents.</p>}
      </Modal>

      <Modal open={bookmarksOpen} title="Bookmarks" onClose={() => setBookmarksOpen(false)} width="sm">
        {(bookmarks ?? []).length ? (
          <div className="space-y-2">
            {bookmarks!.map((bookmark) => (
              <div key={bookmark.id} className="flex items-center justify-between gap-2 rounded-lg p-2" style={{ background: "var(--surface-2)" }}>
                <button className="min-w-0 flex-1 text-left" onClick={() => { if (bookmark.page) setPage(bookmark.page); setBookmarksOpen(false); }}>
                  <div className="truncate text-sm">{bookmark.title}</div>
                  {bookmark.selectedText && <div className="truncate text-xs" style={{ color: "var(--muted)" }}>“{bookmark.selectedText}”</div>}
                </button>
                <Button variant="ghost" className="px-2" aria-label={`Delete bookmark ${bookmark.title}`} onClick={() => void deleteBookmark(bookmark.id)}><X size={14} /></Button>
              </div>
            ))}
          </div>
        ) : <p className="text-sm" style={{ color: "var(--muted)" }}>No bookmarks yet. Select text or use the bookmark button.</p>}
      </Modal>
    </div>
  );
}

function highlightText(text: string, query: string): ReactNode {
  const needle = query.trim();
  if (needle.length < 2) return text;
  const index = text.toLowerCase().indexOf(needle.toLowerCase());
  if (index < 0) return text;
  return (
    <>
      {text.slice(0, index)}
      <mark className="rounded px-0.5" style={{ background: "rgba(251,90,23,0.36)", color: "inherit" }}>{text.slice(index, index + needle.length)}</mark>
      {text.slice(index + needle.length)}
    </>
  );
}
