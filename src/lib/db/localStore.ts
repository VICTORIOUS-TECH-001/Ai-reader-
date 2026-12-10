import { db, ownerId } from "./schema";
import type {
  AIConversation,
  Annotation,
  AudioChunk,
  Audiobook,
  Bookmark,
  Collection,
  CollectionMembership,
  Flashcard,
  LibraryStats,
  Quiz,
  QuizAttempt,
  ReadingSession,
  StoredDocument,
  StudyNote,
  UserPreferences,
  VocabularyEntry,
} from "@/types";

export const defaultPreferences = (): UserPreferences => ({
  id: "default",
  theme: "dark",
  readerTheme: "dark",
  readerColorMode: "night",
  textDirection: "ltr",
  twoPageLandscape: false,
  singleColumn: false,
  pageScaling: "fit",
  pageScaleCustom: 1,
  fontSize: 18,
  lineHeight: 1.7,
  fontFamily: "serif",
  margins: "normal",
  defaultWpm: 300,
  ttsSpeed: 1,
  ttsVoice: "",
  strictDocumentOnly: true,
  aiMode: "rag",
  ttsMode: "browser",
  autoSync: false,
  reduceMotion: false,
  dailyGoalMinutes: 25,
  updatedAt: Date.now(),
});

type WithOwner<T> = T & { ownerId?: string };
const scoped = <T extends object>(value: T): WithOwner<T> => ({ ...value, ownerId: ownerId() });

export async function getPreferences(): Promise<UserPreferences> {
  return (await db.preferences.get("default")) ?? defaultPreferences();
}

export async function setPreferences(value: UserPreferences): Promise<void> {
  await db.preferences.put(scoped({ ...value, id: "default", updatedAt: Date.now() }));
}

export async function listDocuments(includeDeleted = false): Promise<StoredDocument[]> {
  const docs = (await db.documents.toArray()) as WithOwner<StoredDocument>[];
  return docs
    .filter((doc) => doc.ownerId === ownerId() || !doc.ownerId)
    .filter((doc) => includeDeleted || !doc.deletedAt)
    .sort((a, b) => (b.lastOpenedAt ?? b.createdAt) - (a.lastOpenedAt ?? a.createdAt));
}

export async function getDocument(id: string): Promise<StoredDocument | undefined> {
  return db.documents.get(id);
}

export async function putDocument(doc: StoredDocument): Promise<void> {
  await db.documents.put(scoped(doc));
}

export async function putBinaryAsset(id: string, documentId: string, blob: Blob, kind: string): Promise<void> {
  // Store ArrayBuffer rather than a browser Blob: it is structured-cloneable in
  // every IndexedDB implementation and survives backup/restore consistently.
  const data = await blob.arrayBuffer();
  await db.binaryAssets.put({
    id,
    documentId,
    data,
    mimeType: blob.type,
    kind,
    updatedAt: Date.now(),
  });
}

export async function getBinaryAsset(id: string): Promise<Blob | undefined> {
  const record = await db.binaryAssets.get(id);
  if (!record) return undefined;
  if (record.data) return new Blob([record.data], { type: record.mimeType ?? "application/octet-stream" });
  return record.blob;
}

export async function softDeleteDocument(id: string): Promise<void> {
  const doc = await db.documents.get(id);
  if (!doc) return;
  await db.documents.put({ ...doc, deletedAt: Date.now(), updatedAt: Date.now() });
}

export async function restoreDocument(id: string): Promise<void> {
  const doc = await db.documents.get(id);
  if (!doc) return;
  const { deletedAt: _deletedAt, ...rest } = doc;
  await db.documents.put({ ...rest, updatedAt: Date.now() });
}

export async function permanentlyDeleteDocument(id: string): Promise<void> {
  await db.transaction(
    "rw",
    [
      db.documents,
      db.binaryAssets,
      db.annotations,
      db.bookmarks,
      db.notes,
      db.flashcards,
      db.quizzes,
      db.quizAttempts,
      db.conversations,
      db.audiobooks,
      db.audioChunks,
      db.readingSessions,
      db.vocabulary,
    ],
    async () => {
      await db.documents.delete(id);
      await db.binaryAssets.where("documentId").equals(id).delete();
      await db.annotations.where("documentId").equals(id).delete();
      await db.bookmarks.where("documentId").equals(id).delete();
      await db.notes.where("documentId").equals(id).delete();
      await db.flashcards.where("documentId").equals(id).delete();
      // Attempts hang off quizzes, not documents: collect quiz ids first.
      const quizIds = (await db.quizzes.where("documentId").equals(id).primaryKeys()) as string[];
      for (const quizId of quizIds) await db.quizAttempts.where("quizId").equals(quizId).delete();
      await db.quizzes.where("documentId").equals(id).delete();
      await db.conversations.where("documentId").equals(id).delete();
      await db.readingSessions.where("documentId").equals(id).delete();
      // vocabulary has no documentId index, so filter in memory.
      const vocabularyIds = (await db.vocabulary.toArray())
        .filter((entry) => entry.documentId === id)
        .map((entry) => entry.id);
      await db.vocabulary.bulkDelete(vocabularyIds);
      const audioIds = (await db.audiobooks.where("documentId").equals(id).primaryKeys()) as string[];
      for (const audioId of audioIds) await db.audioChunks.where("audiobookId").equals(audioId).delete();
      await db.audiobooks.where("documentId").equals(id).delete();
    },
  );
}

export async function listAnnotations(documentId?: string): Promise<Annotation[]> {
  const all = (await db.annotations.toArray()) as WithOwner<Annotation>[];
  return all.filter(
    (item) => (item.ownerId === ownerId() || !item.ownerId) && !item.deletedAt && (!documentId || item.documentId === documentId),
  );
}
export async function putAnnotation(item: Annotation): Promise<void> {
  await db.annotations.put(scoped(item));
}
export async function deleteAnnotation(id: string): Promise<void> {
  const item = await db.annotations.get(id);
  if (item) await db.annotations.put({ ...item, deletedAt: Date.now(), updatedAt: Date.now() });
}

export async function listBookmarks(documentId?: string): Promise<Bookmark[]> {
  const all = (await db.bookmarks.toArray()) as WithOwner<Bookmark>[];
  return all.filter((item) => (item.ownerId === ownerId() || !item.ownerId) && (!documentId || item.documentId === documentId));
}
export async function putBookmark(item: Bookmark): Promise<void> {
  await db.bookmarks.put(scoped(item));
}
export async function deleteBookmark(id: string): Promise<void> {
  await db.bookmarks.delete(id);
}

export async function listNotes(documentId?: string): Promise<StudyNote[]> {
  const all = (await db.notes.toArray()) as WithOwner<StudyNote>[];
  return all.filter(
    (item) => (item.ownerId === ownerId() || !item.ownerId) && !item.deletedAt && (!documentId || item.documentId === documentId),
  );
}
export async function putNote(item: StudyNote): Promise<void> {
  await db.notes.put(scoped(item));
}
export async function deleteNote(id: string): Promise<void> {
  const item = await db.notes.get(id);
  if (item) await db.notes.put({ ...item, deletedAt: Date.now(), updatedAt: Date.now() });
}

export async function listFlashcards(documentId?: string): Promise<Flashcard[]> {
  const all = (await db.flashcards.toArray()) as WithOwner<Flashcard>[];
  return all.filter(
    (item) => (item.ownerId === ownerId() || !item.ownerId) && !item.deletedAt && (!documentId || item.documentId === documentId),
  );
}
export async function putFlashcard(item: Flashcard): Promise<void> {
  await db.flashcards.put(scoped(item));
}

export async function listVocabulary(): Promise<VocabularyEntry[]> {
  const all = (await db.vocabulary.toArray()) as WithOwner<VocabularyEntry>[];
  return all.filter((item) => item.ownerId === ownerId() || !item.ownerId);
}
export async function putVocabulary(item: VocabularyEntry): Promise<void> {
  await db.vocabulary.put(scoped(item));
}
export async function deleteVocabulary(id: string): Promise<void> {
  await db.vocabulary.delete(id);
}

export async function listQuizzes(documentId?: string): Promise<Quiz[]> {
  const all = (await db.quizzes.toArray()) as WithOwner<Quiz>[];
  return all.filter((item) => (item.ownerId === ownerId() || !item.ownerId) && (!documentId || item.documentId === documentId));
}
export async function putQuiz(item: Quiz): Promise<void> {
  await db.quizzes.put(scoped(item));
}
export async function putQuizAttempt(item: QuizAttempt): Promise<void> {
  await db.quizAttempts.put(scoped(item));
}

export async function listConversations(documentId?: string): Promise<AIConversation[]> {
  const all = (await db.conversations.toArray()) as WithOwner<AIConversation>[];
  return all.filter((item) => (item.ownerId === ownerId() || !item.ownerId) && (!documentId || item.documentId === documentId));
}
export async function putConversation(item: AIConversation): Promise<void> {
  await db.conversations.put(scoped(item));
}

export async function listAudiobooks(): Promise<Audiobook[]> {
  const all = (await db.audiobooks.toArray()) as WithOwner<Audiobook>[];
  return all.filter((item) => item.ownerId === ownerId() || !item.ownerId);
}
export async function putAudiobook(item: Audiobook): Promise<void> {
  await db.audiobooks.put(scoped(item));
}
export async function getAudiobook(id: string): Promise<Audiobook | undefined> {
  return db.audiobooks.get(id);
}
export async function listAudioChunks(audiobookId: string): Promise<AudioChunk[]> {
  return (await db.audioChunks.where("audiobookId").equals(audiobookId).sortBy("chunkIndex")) as AudioChunk[];
}
export async function putAudioChunk(item: AudioChunk): Promise<void> {
  await db.audioChunks.put(scoped(item));
}
export async function deleteAudioJob(id: string): Promise<void> {
  await db.transaction("rw", [db.audiobooks, db.audioChunks, db.meta], async () => {
    await db.audioChunks.where("audiobookId").equals(id).delete();
    await db.audiobooks.delete(id);
    await db.meta.delete(`audio:cursor:${id}`);
  });
}

export async function putReadingSession(item: ReadingSession): Promise<void> {
  await db.readingSessions.put(scoped(item));
}
export async function listReadingSessions(): Promise<ReadingSession[]> {
  const all = (await db.readingSessions.toArray()) as WithOwner<ReadingSession>[];
  return all.filter((item) => item.ownerId === ownerId() || !item.ownerId);
}

export async function listCollections(): Promise<Collection[]> {
  return (await db.collections.toArray()) as WithOwner<Collection>[];
}

export async function getCollection(id: string): Promise<Collection | undefined> {
  return db.collections.get(id);
}

export async function createCollection(collection: Collection): Promise<void> {
  await db.collections.put(scoped({ ...collection, createdAt: Date.now(), updatedAt: Date.now() }));
}

export async function updateCollection(collection: Collection): Promise<void> {
  await db.collections.put(scoped({ ...collection, updatedAt: Date.now() }));
}

export async function deleteCollection(id: string): Promise<void> {
  await db.transaction("rw", [db.collections, db.collectionMemberships], async () => {
    await db.collections.delete(id);
    await db.collectionMemberships.where("collectionId").equals(id).delete();
  });
}

export async function listCollectionMemberships(collectionId: string): Promise<CollectionMembership[]> {
  return (await db.collectionMemberships.where("collectionId").equals(collectionId).toArray()) as CollectionMembership[];
}

export async function addToCollection(collectionId: string, documentId: string): Promise<void> {
  const existing = await db.collectionMemberships.where({ collectionId, documentId }).first();
  if (!existing) {
    await db.collectionMemberships.put(scoped({ collectionId, documentId, addedAt: Date.now() }));
  }
}

export async function removeFromCollection(collectionId: string, documentId: string): Promise<void> {
  await db.collectionMemberships.where({ collectionId, documentId }).delete();
}

export async function updateDocumentLibraryFields(
  doc: StoredDocument,
  patch: {
    favorites?: boolean;
    toRead?: boolean;
    haveRead?: boolean;
    authors?: string[];
    series?: string;
    seriesIndex?: number;
    folder?: string;
    collectionIds?: string[];
  },
): Promise<void> {
  await putDocument({
    ...doc,
    favorites: patch.favorites ?? doc.favorites,
    toRead: patch.toRead ?? doc.toRead,
    haveRead: patch.haveRead ?? doc.haveRead,
    authors: patch.authors ?? doc.authors,
    series: patch.series ?? doc.series,
    seriesIndex: patch.seriesIndex ?? doc.seriesIndex,
    folder: patch.folder ?? doc.folder,
    collectionIds: patch.collectionIds ?? doc.collectionIds,
    updatedAt: Date.now(),
  });
}

export async function getLibraryStats(): Promise<LibraryStats> {
  // Same owner scoping as listDocuments(): legacy records without ownerId count.
  const docs = ((await db.documents.toArray()) as WithOwner<StoredDocument>[]).filter(
    (doc) => doc.ownerId === ownerId() || !doc.ownerId,
  );
  const collections = await listCollections();
  const active = docs.filter((doc) => !doc.deletedAt);
  const inTrash = docs.filter((doc) => doc.deletedAt);
  const read = active.filter((doc) => doc.haveRead);
  const toRead = active.filter((doc) => doc.toRead);
  const favorite = active.filter((doc) => doc.favorites);
  const byFormat: Record<string, number> = {};
  const byAuthor: Record<string, number> = {};
  const bySeries: Record<string, number> = {};
  for (const doc of active) {
    byFormat[doc.format] = (byFormat[doc.format] ?? 0) + 1;
    for (const author of doc.authors) {
      const key = author.trim().toLowerCase();
      if (key) byAuthor[key] = (byAuthor[key] ?? 0) + 1;
    }
    if (doc.series) bySeries[doc.series] = (bySeries[doc.series] ?? 0) + 1;
  }
  if (inTrash.length) byFormat["trash"] = inTrash.length;
  return {
    total: active.length,
    inTrash: inTrash.length,
    read: read.length,
    toRead: toRead.length,
    favorite: favorite.length,
    byFormat,
    byAuthor,
    bySeries,
    collections: collections.length,
  };
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined;
}
export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value, updatedAt: Date.now() });
}

export async function clearAllData(): Promise<void> {
  await db.transaction(
    "rw",
    [
      db.documents,
      db.binaryAssets,
      db.annotations,
      db.bookmarks,
      db.notes,
      db.flashcards,
      db.quizzes,
      db.quizAttempts,
      db.conversations,
      db.vocabulary,
      db.audiobooks,
      db.audioChunks,
      db.readingSessions,
      db.collections,
      db.collectionMemberships,
      db.preferences,
      db.meta,
    ],
    async () => {
      await Promise.all([
        db.documents.clear(),
        db.binaryAssets.clear(),
        db.annotations.clear(),
        db.bookmarks.clear(),
        db.notes.clear(),
        db.flashcards.clear(),
        db.quizzes.clear(),
        db.quizAttempts.clear(),
        db.conversations.clear(),
        db.vocabulary.clear(),
        db.audiobooks.clear(),
        db.audioChunks.clear(),
        db.readingSessions.clear(),
        db.collections.clear(),
        db.collectionMemberships.clear(),
        db.preferences.clear(),
        db.meta.clear(),
      ]);
    },
  );
}
