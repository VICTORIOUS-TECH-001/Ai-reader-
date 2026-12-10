import Dexie, { type EntityTable } from "dexie";
import type {
  AIConversation,
  Annotation,
  AudioChunk,
  Audiobook,
  Bookmark,
  Collection,
  CollectionMembership,
  Flashcard,
  Quiz,
  QuizAttempt,
  ReadingSession,
  StoredDocument,
  StudyNote,
  UserPreferences,
  VocabularyEntry,
} from "@/types";

export const DB_NAME = "fire-counsel-ai-reader";
export const DB_VERSION = 3;

export class ReaderDatabase extends Dexie {
  documents!: EntityTable<StoredDocument, "id">;
  binaryAssets!: EntityTable<{
    id: string;
    documentId: string;
    data?: ArrayBuffer;
    blob?: Blob;
    mimeType?: string;
    kind: string;
    updatedAt: number;
  }, "id">;
  annotations!: EntityTable<Annotation, "id">;
  bookmarks!: EntityTable<Bookmark, "id">;
  notes!: EntityTable<StudyNote, "id">;
  flashcards!: EntityTable<Flashcard, "id">;
  quizzes!: EntityTable<Quiz, "id">;
  quizAttempts!: EntityTable<QuizAttempt, "id">;
  collections!: EntityTable<Collection, "id">;
  collectionMemberships!: Dexie.Table<CollectionMembership, ["collectionId", "documentId"]>;
  conversations!: EntityTable<AIConversation, "id">;
  vocabulary!: EntityTable<VocabularyEntry, "id">;
  audiobooks!: EntityTable<Audiobook, "id">;
  audioChunks!: EntityTable<AudioChunk, "id">;
  readingSessions!: EntityTable<ReadingSession, "id">;
  preferences!: EntityTable<UserPreferences, "id">;
  meta!: EntityTable<{ key: string; value: unknown; updatedAt: number }, "key">;

  constructor() {
    super(DB_NAME);
    // Version 1 is the imported baseline schema; retain it so existing users
    // upgrade rather than lose data. Version 3 adds owner scope + new entities.
    this.version(1).stores({
      documents: "id, title, format, createdAt, updatedAt, hash, lastOpenedAt",
      annotations: "id, documentId, page, createdAt, type",
      bookmarks: "id, documentId, page, createdAt",
      notes: "id, documentId, createdAt, updatedAt, type",
      flashcards: "id, documentId, dueAt, createdAt, updatedAt",
      audiobooks: "id, documentId, createdAt, updatedAt, status",
      preferences: "id",
    });
    this.version(2)
      .stores({
        documents: "id, ownerId, title, format, createdAt, updatedAt, hash, lastOpenedAt, status, deletedAt",
        binaryAssets: "id, documentId, kind, updatedAt",
        annotations: "id, ownerId, documentId, page, createdAt, type, deletedAt",
        bookmarks: "id, ownerId, documentId, page, createdAt",
        notes: "id, ownerId, documentId, createdAt, updatedAt, type, deletedAt",
        flashcards: "id, ownerId, documentId, dueAt, createdAt, updatedAt, deletedAt",
        audiobooks: "id, ownerId, documentId, createdAt, updatedAt, status",
        audioChunks: "id, ownerId, audiobookId, chunkIndex, status, textHash, settingsHash",
        preferences: "id, ownerId",
      })
      .upgrade(async (tx) => {
        const owner = ownerId();
        for (const table of ["documents", "annotations", "bookmarks", "notes", "flashcards", "audiobooks", "audioChunks", "preferences"]) {
          await tx.table(table).toCollection().modify((record: { ownerId?: string }) => {
            if (!record.ownerId) record.ownerId = owner;
          });
        }
      });
    this.version(3)
      .stores({
        documents: "id, ownerId, title, format, createdAt, updatedAt, hash, lastOpenedAt, status, deletedAt",
        binaryAssets: "id, documentId, kind, updatedAt",
        annotations: "id, ownerId, documentId, page, createdAt, type, deletedAt",
        bookmarks: "id, ownerId, documentId, page, createdAt",
        notes: "id, ownerId, documentId, createdAt, updatedAt, type, deletedAt",
        flashcards: "id, ownerId, documentId, dueAt, createdAt, updatedAt, deletedAt",
        audiobooks: "id, ownerId, documentId, createdAt, updatedAt, status",
        audioChunks: "id, ownerId, audiobookId, chunkIndex, status, textHash, settingsHash",
        readingSessions: "id, ownerId, documentId, mode, startedAt",
        vocabulary: "id, ownerId, word, language, nextReviewAt, createdAt",
      quizzes: "id, ownerId, documentId, createdAt",
      quizAttempts: "id, ownerId, quizId, createdAt",
      conversations: "id, ownerId, documentId, createdAt, updatedAt",
      collections: "id",
      collectionMemberships: "collectionId, documentId, addedAt",
      preferences: "id, ownerId",
      meta: "key, updatedAt",
      })
      .upgrade(async (tx) => {
        const owner = ownerId();
        for (const table of ["documents", "annotations", "bookmarks", "notes", "flashcards", "audiobooks", "audioChunks", "preferences"]) {
          await tx.table(table).toCollection().modify((record: { ownerId?: string }) => {
            if (!record.ownerId) record.ownerId = owner;
          });
        }
      });
    // v4/v5: collectionMemberships was declared with a single-field primary
    // key (collectionId), so a second document added to the same collection
    // overwrote the first. Dexie cannot change a primary key in place: drop
    // the store in v4 and recreate it in v5 with the compound key the rest of
    // the code assumes. At most one membership row per collection existed
    // because of the bug, so nothing usable is lost.
    this.version(4).stores({ collectionMemberships: null });
    this.version(5).stores({ collectionMemberships: "[collectionId+documentId], addedAt" });
  }
}

export const db = new ReaderDatabase();

export function ownerId(): string {
  const key = "fc-reader:owner-id";
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const value =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `local-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  localStorage.setItem(key, value);
  return value;
}
