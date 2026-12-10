// Honest product/feature inventory. ReadEra was used only as a UX reference;
// no source, asset, logo, screen or private implementation was copied.
export type FeatureStatus = "working" | "partial" | "prepared" | "later";

export interface FeatureItem {
  name: string;
  status: FeatureStatus;
  detail: string;
}

export const FEATURE_STATUS: FeatureItem[] = [
  { name: "Library, search, sort, duplicate handling, trash/undo", status: "working", detail: "PDF, EPUB, TXT, MD, DOCX; source files in IndexedDB." },
  { name: "PDF canvas + selectable text layer + annotation overlays", status: "working", detail: "PDF.js TextLayer, page rendering, highlights and page navigation." },
  { name: "EPUB spine chapters, DOCX paragraphs, TXT/MD text", status: "working", detail: "Original TypeScript parsers with ZIP path and size limits." },
  { name: "Themes, font controls, responsive shell, keyboard access", status: "working", detail: "Four themes, desktop/tablet/mobile nav, dialogs and shortcuts." },
  { name: "Read Aloud (browser SpeechSynthesis)", status: "working", detail: "Works immediately offline; cannot be captured as WAV." },
  { name: "Resumable chunk audio jobs, retry, cache, manifest, export", status: "working", detail: "Browser playback is resumable; WAV export requires a capture-capable server TTS provider." },
  { name: "Kokoro-ready / GLM / OpenAI-compatible / Ollama adapters", status: "prepared", detail: "Server endpoints configured by environment; no model or paid key bundled." },
  { name: "RSVP speed reading with ORP", status: "working", detail: "Clause-aware pauses, WPM control, session history and keyboard controls." },
  { name: "Document-grounded AI, strict mode, citations", status: "working", detail: "Server provider optional; deterministic local extractive fallback works offline." },
  { name: "Smart Notes, flashcards, quizzes, FSRS reviews", status: "working", detail: "All generated items retain source references; ts-fsrs runs locally." },
  { name: "Dictionary + vocabulary SRS", status: "working", detail: "Dictionary API with timeout, persistent cache and manual save fallback." },
  { name: "Research desk: source cards, Crossref/OpenAlex, bibliography", status: "working", detail: "External APIs are optional and clearly separated from document evidence." },
  { name: "Neon owner-scoped metadata sync", status: "prepared", detail: "SQL migrations and Worker API; PDFs, chat and audio remain local." },
  { name: "PWA offline shell", status: "working", detail: "Manifest and cache-first service worker for app assets and brand files." },
  { name: "OCR for scanned PDFs", status: "later", detail: "Import warns when no PDF text layer is found; no OCR engine bundled." },
  { name: "Mind maps, EPUB M4B chapters, handwriting, collaborative research", status: "later", detail: "Data model and extension points exist; no visible fake controls are shipped." },
];

export function statusLabel(status: FeatureStatus): string {
  return { working: "Working", partial: "Partial", prepared: "Prepared", later: "Later" }[status];
}
