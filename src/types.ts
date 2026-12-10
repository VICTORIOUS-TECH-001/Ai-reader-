// Core typed data model. Binary document payloads and generated audio stay in
// IndexedDB / OPFS; Neon syncs owner-scoped metadata only.
export type View =
  | "dashboard"
  | "library"
  | "reader"
  | "listen"
  | "speed"
  | "study"
  | "dictionary"
  | "research"
  | "notes"
  | "ai"
  | "settings";

export type DocumentFormat = "pdf" | "epub" | "txt" | "md" | "docx";
export type ReaderTheme = "dark" | "light" | "sepia" | "contrast";
export type AccessibleTheme = ReaderTheme;
export type ReaderColorMode = "day" | "night" | "sepia" | "twilight" | "console";
export type TextDirection = "ltr" | "rtl";
export type AnnotationType = "highlight" | "underline" | "strikethrough" | "note" | "bookmark";
export type DocumentStatus = "ready" | "processing" | "error" | "missing";
export type BookFormat = DocumentFormat | "mobi" | "cbz" | "fb2" | "html";

export interface BookMetadata {
  author?: string;
  publisher?: string;
  published?: string;
  isbn?: string;
  language?: string;
  description?: string;
  subject?: string[];
  cover?: string;
  pageCount?: number;
  wordCount?: number;
  encrypted?: boolean;
  [key: string]: unknown;
}

export interface Collection {
  id: string;
  title: string;
  color: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CollectionMembership {
  collectionId: string;
  documentId: string;
  addedAt: number;
}

export interface LibraryStats {
  total: number;
  inTrash: number;
  read: number;
  toRead: number;
  favorite: number;
  byFormat: Record<string, number>;
  byAuthor: Record<string, number>;
  bySeries: Record<string, number>;
  collections: number;
}

export interface ReadingLocation {
  page?: number;
  chapter?: string;
  cfi?: string;
  offset?: number;
  percentage?: number;
  xpath?: string;
  paragraphIndex?: number;
  [key: string]: unknown;
}

export interface DocumentChunk {
  text: string;
  page?: number;
  chapter?: string;
  paragraphIndex?: number;
  offset?: number;
  location?: ReadingLocation;
}

export interface DocumentContents {
  chapters?: Array<{ id: string; title: string; href?: string; start?: number; end?: number }>;
  fullText?: string;
  chunks?: DocumentChunk[];
  pageText?: string[];
  toc?: Array<{ id: string; title: string; level: number; href?: string; page?: number }>;
}

export interface StoredDocument {
  id: string;
  title: string;
  format: DocumentFormat;
  size: number;
  hash: string;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt?: number;
  metadata: BookMetadata;
  status: DocumentStatus;
  sourceName: string;
  mimeType: string;
  progress: ReadingProgress;
  chunks?: DocumentChunk[];
  chapters?: DocumentContents["chapters"];
  fullText?: string;
  pageText?: string[];
  toc?: DocumentContents["toc"];
  cover?: string;
  error?: string;
  deletedAt?: number;
  favorites: boolean;
  toRead: boolean;
  haveRead: boolean;
  authors: string[];
  series: string;
  seriesIndex?: number;
  folder?: string;
  collectionIds: string[];
}

export interface ReadingProgress {
  page?: number;
  chapter?: string;
  cfiOrOffset?: string;
  percentage: number;
  location: ReadingLocation;
  updatedAt: number;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
  page?: number;
}

export interface TextOffsets {
  start: number;
  end: number;
}

export interface Annotation {
  id: string;
  documentId: string;
  documentHash?: string;
  page?: number;
  chapter?: string;
  cfi?: string;
  quote: string;
  textOffsets?: TextOffsets;
  boundingBoxes?: BoundingBox[];
  type: AnnotationType;
  colour: string;
  note?: string;
  anchorContext?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface Bookmark {
  id: string;
  documentId: string;
  page?: number;
  location: ReadingLocation;
  selectedText?: string;
  title: string;
  note?: string;
  colour?: string;
  createdAt: number;
}

export interface StudyNote {
  id: string;
  documentId?: string;
  title: string;
  content: string;
  sourceQuote?: string;
  page?: number;
  type: "manual" | "ai" | "summary" | "excerpt" | "smart";
  tags: string[];
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface Flashcard {
  id: string;
  documentId?: string;
  front: string;
  back: string;
  sourceReference?: string;
  type: "basic" | "cloze" | "image" | "reverse";
  difficulty?: "easy" | "medium" | "hard";
  tags?: string[];
  metadata: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
  card?: unknown;
  dueAt?: number;
  state?: number;
  reps?: number;
  lapses?: number;
}

export interface QuizQuestion {
  id: string;
  type: "mcq" | "true-false" | "short-answer" | "cloze";
  prompt: string;
  options?: string[];
  correctAnswer: string;
  explanation: string;
  sourceReference: string;
  sourceSnippet?: string;
}

export interface Quiz {
  id: string;
  documentId?: string;
  title: string;
  questions: QuizQuestion[];
  settings: { count?: number; difficulty?: string; types?: string[] };
  createdAt: number;
}

export interface QuizAttempt {
  id: string;
  quizId: string;
  answers: Record<string, string>;
  score?: number;
  durationMs?: number;
  topicScores?: Record<string, number>;
  completedAt?: number;
  createdAt: number;
}

export interface VocabularyEntry {
  id: string;
  word: string;
  language: string;
  phonetic?: string;
  definitions?: string[];
  partOfSpeech?: string;
  definition?: string;
  examples?: string[];
  source: "dictionary" | "local" | "manual" | "document";
  context?: string;
  documentId?: string;
  page?: number;
  tags: string[];
  createdAt: number;
  lastReviewedAt?: number;
  nextReviewAt?: number;
  card?: unknown;
  state?: number;
  reps?: number;
  lapses?: number;
}

export interface Citation {
  page?: number;
  chapter?: string;
  snippet: string;
  location?: ReadingLocation;
  documentId?: string;
  title?: string;
}

export interface SourceReference extends Citation {
  id?: string;
  documentId?: string;
  title?: string;
  author?: string;
  year?: string;
  url?: string;
  confidence?: number;
}

export interface AIMessage {
  id: string;
  role: "system" | "user" | "assistant";
  content: string;
  createdAt: number;
  citations?: Citation[];
  sourceReferences?: SourceReference[];
}

export interface AIConversation {
  id: string;
  documentId?: string;
  title: string;
  messages: AIMessage[];
  sourceReferences: SourceReference[];
  createdAt: number;
  updatedAt: number;
}

export interface AudioChunk {
  id: string;
  audiobookId: string;
  chapterId?: string;
  chunkIndex: number;
  textHash: string;
  text: string;
  voiceId: string;
  settingsHash: string;
  audioBlob?: Blob;
  audioData?: ArrayBuffer;
  mimeType?: string;
  sampleRate?: number;
  durationMs: number;
  status: "pending" | "complete" | "error";
  retryCount: number;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

export interface AudioChapter {
  id: string;
  audiobookId: string;
  chapterIndex: number;
  title: string;
  sourceStart?: number;
  sourceEnd?: number;
  audioObjectKey?: string;
  durationMs: number;
  status: "pending" | "complete" | "error";
}

export interface AudioManifest {
  version: 1;
  documentId: string;
  documentHash?: string;
  title: string;
  voiceId: string;
  language: string;
  createdAt: number;
  updatedAt: number;
  sampleRate: number;
  settingsHash: string;
  chunks: Array<{
    id: string;
    index: number;
    textHash: string;
    durationMs: number;
    byteLength?: number;
    chapter?: string;
    sampleRate?: number;
  }>;
}

export interface Audiobook {
  id: string;
  documentId: string;
  title: string;
  voiceId: string;
  language: string;
  status: "queued" | "processing" | "ready" | "paused" | "error" | "complete";
  totalDurationMs: number;
  totalChunks: number;
  completedChunks: number;
  outputFormat?: "wav" | "mp3" | "m4b";
  manifest?: AudioManifest;
  mode?: "browser" | "server" | "kokoro";
  speed?: number;
  createdAt: number;
  updatedAt: number;
  error?: string;
}

export interface ReadingSession {
  id: string;
  documentId?: string;
  mode: "normal" | "rsvp" | "guided" | "audio";
  wpm?: number;
  wordsPresented?: number;
  wordsCompleted?: number;
  comprehensionScore?: number;
  durationMs: number;
  metadata?: Record<string, unknown>;
  startedAt: number;
}

export interface UserPreferences {
  id: string;
  theme: ReaderTheme;
  readerTheme: ReaderTheme;
  readerColorMode: ReaderColorMode;
  textDirection: TextDirection;
  twoPageLandscape: boolean;
  singleColumn: boolean;
  pageScaling: "fit" | "actual" | "custom";
  pageScaleCustom: number;
  fontSize: number;
  lineHeight: number;
  fontFamily: "serif" | "sans" | "dyslexic";
  margins: "narrow" | "normal" | "wide";
  defaultWpm: number;
  ttsSpeed: number;
  ttsVoice: string;
  strictDocumentOnly: boolean;
  aiMode: "local" | "server" | "ollama" | "rag";
  ttsMode: "browser" | "server" | "kokoro";
  autoSync: boolean;
  reduceMotion: boolean;
  dailyGoalMinutes: number;
  updatedAt: number;
  [key: string]: unknown;
}

export interface AppState {
  activeView: View;
  activeDocumentId: string | null;
  activeChapterId: string | null;
  activePage: number;
  selectedText: string;
  searchQuery: string;
  isPlaying: boolean;
  playbackRate: number;
  miniPlayerVisible: boolean;
  sidebarOpen: boolean;
  preferences: UserPreferences;
}

export interface ImportOptions {
  duplicateAction?: "ask" | "replace" | "keep-both" | "skip";
  replaceId?: string;
  password?: string;
}

export interface ImportResult {
  document: StoredDocument;
  duplicateOf?: string;
  replaced?: boolean;
  warnings: string[];
}

export interface ExportBundle {
  format: "fc-reader-backup";
  version: 2;
  exportedAt: number;
  app: string;
  documents: StoredDocument[];
  annotations: Annotation[];
  bookmarks: Bookmark[];
  notes: StudyNote[];
  flashcards: Flashcard[];
  quizzes: Quiz[];
  quizAttempts: QuizAttempt[];
  conversations: AIConversation[];
  vocabulary: VocabularyEntry[];
  audiobooks: Omit<Audiobook, "manifest">[];
  audioChunks: Array<Omit<AudioChunk, "audioBlob" | "audioData"> & { audioBase64?: string }>;
  readingSessions: ReadingSession[];
  preferences: UserPreferences;
  checksums?: Record<string, string>;
}
