// Core domain types for Fire Counsel Reader.
// These mirror the data model in the master engineering prompt (Section 12)
// but are adapted for a local-first (IndexedDB) application.

export type DocFormat = "pdf" | "epub" | "txt" | "md" | "docx";

export type ReadingTheme = "dark" | "light" | "sepia" | "contrast";

export interface ReadingLocation {
  page?: number;
  chapter?: string;
  offset?: number;
  cfi?: string; // EPUB CFI when supported
}

export interface StoredDocument {
  id: string;
  hash: string; // content hash (sha-256) used for duplicate detection
  title: string;
  filename: string;
  format: DocFormat;
  mimeType: string;
  size: number;
  addedAt: number;
  updatedAt: number;
  lastOpenedAt?: number;
  totalPages?: number;
  totalWords?: number;
  author?: string;
  cover?: string; // data URL
  blobKey?: string; // key in the binaries store (IndexedDB)
  collectionIds: string[];
  favourite: boolean;
  readingProgressPct: number;
  lastLocation?: ReadingLocation;
  status: "processing" | "ready" | "error";
  error?: string;
}

export interface Collection {
  id: string;
  name: string;
  color: string;
  createdAt: number;
}

export interface Bookmark {
  id: string;
  docId: string;
  page?: number;
  location?: ReadingLocation;
  selectedText?: string;
  title: string;
  note?: string;
  color: string;
  createdAt: number;
}

export type AnnotationType = "highlight" | "underline" | "strike" | "note";

export interface BBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Annotation {
  id: string;
  docId: string;
  page?: number;
  quote: string;
  textOffsets?: [number, number];
  boundingBoxes?: BBox[];
  type: AnnotationType;
  color: string;
  note?: string;
  anchorContext?: string; // surrounding text to re-anchor after file replacement
  createdAt: number;
  updatedAt: number;
}

export interface VocabEntry {
  id: string;
  word: string;
  language: string;
  phonetic?: string;
  definition?: string;
  source: "dictionary" | "ai" | "manual";
  context?: string;
  docId?: string;
  page?: number;
  tags: string[];
  nextReviewAt?: number;
  createdAt: number;
}

// Scheduling fields are produced by ts-fsrs and stored verbatim.
export interface Flashcard {
  id: string;
  docId?: string;
  front: string;
  back: string;
  sourceReference?: string; // citation to the source passage
  type: "basic" | "cloze" | "mcq";
  options?: string[]; // for mcq
  fsrsCard?: unknown; // serialized ts-fsrs Card
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface Citation {
  page?: number;
  snippet: string;
  location?: ReadingLocation;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  createdAt: number;
}

export interface ChatConversation {
  id: string;
  docId?: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface AudioChunk {
  id: string;
  jobId: string;
  index: number;
  text: string; // source text for this chunk
  textHash: string;
  audioKey?: string; // key in the binaries store
  durationMs?: number;
  status: "pending" | "done" | "error";
  retryCount: number;
  error?: string;
}

export type AudioJobStatus =
  | "queued"
  | "generating"
  | "done"
  | "error"
  | "paused";

export interface AudioJob {
  id: string;
  docId: string;
  title: string;
  voiceId: string;
  speed: number;
  status: AudioJobStatus;
  createdAt: number;
  updatedAt: number;
  chunks: AudioChunk[];
  outputFormat: "wav" | "webm";
  totalDurationMs: number;
}

// Binary blobs (PDFs, generated audio) live in their own store so we never
// put large binary data into localStorage.
export interface BinaryBlob {
  key: string;
  blob: Blob;
  mime: string;
  createdAt: number;
}
