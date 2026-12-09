// Repository layer over the local database. Keeps UI code free of raw Dexie
// queries and centralises validation/migration concerns.

import { db, kvGet, kvSet } from "./schema";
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
import { sha256Hex } from "@/lib/text/hash";

function uid(prefix = "id"): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}${Date.now().toString(36).slice(-4)}`;
}

// --- documents -----------------------------------------------------------
export async function putDocument(doc: StoredDocument): Promise<void> {
  await db.documents.put(doc);
}

export async function getDocument(id: string): Promise<StoredDocument | undefined> {
  return db.documents.get(id);
}

export async function listDocuments(): Promise<StoredDocument[]> {
  return db.documents.orderBy("addedAt").reverse().toArray();
}

export async function deleteDocument(id: string): Promise<void> {
  const doc = await db.documents.get(id);
  await db.transaction(
    "rw",
    [db.documents, db.bookmarks, db.annotations, db.flashcards, db.conversations, db.audioJobs, db.binaries],
    async () => {
      if (doc?.blobKey) await db.binaries.delete(doc.blobKey);
      await db.bookmarks.where("docId").equals(id).delete();
      await db.annotations.where("docId").equals(id).delete();
      await db.flashcards.where("docId").equals(id).delete();
      await db.conversations.where("docId").equals(id).delete();
      await db.audioJobs.where("docId").equals(id).delete();
      await db.documents.delete(id);
    },
  );
}

/** Detect duplicates by content hash before import. */
export async function findByHash(hash: string): Promise<StoredDocument | undefined> {
  return db.documents.where("hash").equals(hash).first();
}

// --- binary blobs --------------------------------------------------------
export async function putBlob(key: string, blob: Blob, mime: string): Promise<void> {
  await db.binaries.put({ key, blob, mime, createdAt: Date.now() });
}

export async function getBlob(key: string): Promise<Blob | undefined> {
  const row = await db.binaries.get(key);
  return row?.blob;
}

export async function deleteBlob(key: string): Promise<void> {
  await db.binaries.delete(key);
}

// --- collections ---------------------------------------------------------
export async function listCollections(): Promise<Collection[]> {
  return db.collections.orderBy("createdAt").toArray();
}
export async function putCollection(c: Collection): Promise<void> {
  await db.collections.put(c);
}

// --- bookmarks -----------------------------------------------------------
export async function addBookmark(b: Omit<Bookmark, "id" | "createdAt">): Promise<Bookmark> {
  const full: Bookmark = { ...b, id: uid("bm"), createdAt: Date.now() };
  await db.bookmarks.put(full);
  return full;
}
export async function listBookmarks(docId: string): Promise<Bookmark[]> {
  return db.bookmarks.where("docId").equals(docId).sortBy("createdAt");
}

// --- annotations ---------------------------------------------------------
export async function addAnnotation(a: Omit<Annotation, "id" | "createdAt" | "updatedAt">): Promise<Annotation> {
  const now = Date.now();
  const full: Annotation = { ...a, id: uid("an"), createdAt: now, updatedAt: now };
  await db.annotations.put(full);
  return full;
}
export async function updateAnnotation(id: string, patch: Partial<Annotation>): Promise<void> {
  await db.annotations.update(id, { ...patch, updatedAt: Date.now() });
}
export async function listAnnotations(docId: string): Promise<Annotation[]> {
  return db.annotations.where("docId").equals(docId).sortBy("createdAt");
}

// --- flashcards ----------------------------------------------------------
export async function putFlashcard(f: Flashcard): Promise<void> {
  await db.flashcards.put(f);
}
export async function listFlashcards(filter?: { docId?: string }): Promise<Flashcard[]> {
  if (filter?.docId) return db.flashcards.where("docId").equals(filter.docId).toArray();
  return db.flashcards.toArray();
}

// --- vocabulary ----------------------------------------------------------
export async function putVocab(v: VocabEntry): Promise<void> {
  await db.vocab.put(v);
}
export async function listVocab(): Promise<VocabEntry[]> {
  return db.vocab.orderBy("createdAt").reverse().toArray();
}

// --- conversations (chat history) ----------------------------------------
export async function putConversation(c: ChatConversation): Promise<void> {
  await db.conversations.put(c);
}
export async function listConversations(filter?: { docId?: string }): Promise<ChatConversation[]> {
  if (filter?.docId) return db.conversations.where("docId").equals(filter.docId).toArray();
  return db.conversations.orderBy("updatedAt").reverse().toArray();
}

// --- audio jobs ----------------------------------------------------------
export async function putAudioJob(job: AudioJob): Promise<void> {
  await db.audioJobs.put(job);
}
export async function listAudioJobs(docId?: string): Promise<AudioJob[]> {
  if (docId) return db.audioJobs.where("docId").equals(docId).toArray();
  return db.audioJobs.orderBy("createdAt").reverse().toArray();
}

// --- settings / kv -------------------------------------------------------
export const settings = { get: kvGet, set: kvSet };

export { sha256Hex, kvGet, kvSet };
