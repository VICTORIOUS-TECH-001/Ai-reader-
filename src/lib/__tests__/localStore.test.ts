import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/schema";
import {
  addToCollection,
  clearAllData,
  createCollection,
  getLibraryStats,
  listCollections,
  listCollectionMemberships,
  listDocuments,
  listQuizzes,
  listReadingSessions,
  listVocabulary,
  permanentlyDeleteDocument,
  putDocument,
  putQuiz,
  putQuizAttempt,
  putReadingSession,
  putVocabulary,
} from "@/lib/db/localStore";
import type { Quiz, QuizAttempt, ReadingSession, StoredDocument, VocabularyEntry } from "@/types";

function makeDoc(id: string, now = Date.now()): StoredDocument {
  return {
    id,
    title: `Doc ${id}`,
    format: "txt",
    size: 10,
    hash: `hash-${id}`,
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now,
    metadata: {},
    status: "ready",
    sourceName: `${id}.txt`,
    mimeType: "text/plain",
    progress: { percentage: 0, location: {}, updatedAt: now },
    favorites: false,
    toRead: false,
    haveRead: false,
    authors: [],
    series: "",
    collectionIds: [],
  };
}

beforeEach(async () => {
  await clearAllData();
});

describe("clearAllData", () => {
  it("removes collections and memberships along with everything else", async () => {
    const doc = makeDoc("doc_clear");
    await putDocument(doc);
    await createCollection({ id: "col_1", title: "Reading list", color: "#FB5A17", createdAt: 0, updatedAt: 0 });
    await addToCollection("col_1", doc.id);

    expect((await listCollections()).length).toBe(1);
    expect((await listCollectionMemberships("col_1")).length).toBe(1);

    await clearAllData();

    expect(await listDocuments()).toHaveLength(0);
    expect(await listCollections()).toHaveLength(0);
    expect(await listCollectionMemberships("col_1")).toHaveLength(0);
  });
});

describe("permanentlyDeleteDocument", () => {
  it("removes dependent quiz attempts, reading sessions and vocabulary", async () => {
    const doc = makeDoc("doc_delete");
    await putDocument(doc);

    const quiz: Quiz = {
      id: "quiz_1",
      documentId: doc.id,
      title: "Quiz",
      questions: [],
      settings: {},
      createdAt: Date.now(),
    };
    await putQuiz(quiz);
    const attempt: QuizAttempt = {
      id: "attempt_1",
      quizId: quiz.id,
      answers: { q1: "a" },
      score: 1,
      createdAt: Date.now(),
    };
    await putQuizAttempt(attempt);

    const session: ReadingSession = {
      id: "session_1",
      documentId: doc.id,
      mode: "normal",
      durationMs: 100,
      startedAt: Date.now(),
    };
    await putReadingSession(session);

    const vocabulary: VocabularyEntry = {
      id: "vocab_1",
      word: "ephemeral",
      language: "en",
      source: "document",
      documentId: doc.id,
      tags: [],
      createdAt: Date.now(),
    };
    await putVocabulary(vocabulary);

    await permanentlyDeleteDocument(doc.id);

    expect(await listDocuments(true)).toHaveLength(0);
    expect(await listQuizzes(doc.id)).toHaveLength(0);
    expect(await db.quizAttempts.toArray()).toHaveLength(0);
    expect(await listReadingSessions()).toHaveLength(0);
    expect(await listVocabulary()).toHaveLength(0);
    expect(await db.binaryAssets.toArray()).toHaveLength(0);
  });
});

describe("collections", () => {
  it("keeps every document added to the same collection", async () => {
    // Regression: collectionMemberships used to have collectionId as its
    // primary key, so the second membership silently overwrote the first.
    await createCollection({ id: "col_multi", title: "Multi", color: "#FB5A17", createdAt: 0, updatedAt: 0 });
    await addToCollection("col_multi", "doc_a");
    await addToCollection("col_multi", "doc_b");
    await addToCollection("col_multi", "doc_a"); // duplicate is a no-op

    const memberships = await listCollectionMemberships("col_multi");
    expect(memberships.map((entry) => entry.documentId).sort()).toEqual(["doc_a", "doc_b"]);
  });
});

describe("getLibraryStats", () => {
  it("counts legacy records that predate the ownerId scope", async () => {
    const legacy = { ...makeDoc("doc_legacy") } as StoredDocument & { ownerId?: string };
    delete legacy.ownerId;
    // Bypass putDocument() so the record genuinely has no ownerId.
    await db.documents.put(legacy);

    const stats = await getLibraryStats();
    expect(stats.total).toBe(1);
    expect(await listDocuments()).toHaveLength(1);
  });

  it("ignores records owned by someone else", async () => {
    const foreign = { ...makeDoc("doc_foreign"), ownerId: "another-owner" } as StoredDocument & { ownerId: string };
    await db.documents.put(foreign);

    expect((await getLibraryStats()).total).toBe(0);
    expect(await listDocuments()).toHaveLength(0);
  });
});
