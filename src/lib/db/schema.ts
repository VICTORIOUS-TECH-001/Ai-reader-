import Dexie, { type Table } from "dexie";
import type {
  Annotation,
  AudioJob,
  BinaryBlob,
  Bookmark,
  ChatConversation,
  Collection,
  Flashcard,
  StoredDocument,
  VocabEntry,
} from "@/types";

// Fire Counsel Reader — local-first persistence.
//
// Everything the user owns (PDFs as binary blobs, chat history, annotations,
// flashcards, generated audio) lives in the browser via IndexedDB. This is
// intentional: the prompt requires "user pdf and chat history in local storage".
// A small Neon adapter (neonSync.ts) can optionally mirror metadata, but the app
// is fully functional offline with zero server dependencies.

export class CounselDB extends Dexie {
  documents!: Table<StoredDocument, string>;
  collections!: Table<Collection, string>;
  bookmarks!: Table<Bookmark, string>;
  annotations!: Table<Annotation, string>;
  flashcards!: Table<Flashcard, string>;
  conversations!: Table<ChatConversation, string>;
  vocab!: Table<VocabEntry, string>;
  audioJobs!: Table<AudioJob, string>;
  binaries!: Table<BinaryBlob, string>;
  // Simple key/value settings store (theme, provider config, last view, etc.)
  kv!: Table<{ key: string; value: unknown }, string>;

  constructor() {
    super("fire-counsel-reader");
    this.version(1).stores({
      documents:
        "id, hash, title, format, addedAt, lastOpenedAt, status, favourite, readingProgressPct",
      collections: "id, name, createdAt",
      bookmarks: "id, docId, page, createdAt",
      annotations: "id, docId, page, createdAt, type",
      flashcards: "id, docId, createdAt, tags",
      conversations: "id, docId, updatedAt",
      vocab: "id, word, language, nextReviewAt, createdAt",
      audioJobs: "id, docId, status, createdAt",
      binaries: "key, createdAt",
      kv: "key",
    });
  }
}

export const db = new CounselDB();

// --- key/value helpers ---------------------------------------------------
export async function kvGet<T>(key: string, fallback: T): Promise<T> {
  const row = await db.kv.get(key);
  return row ? (row.value as T) : fallback;
}

export async function kvSet<T>(key: string, value: T): Promise<void> {
  await db.kv.put({ key, value });
}
