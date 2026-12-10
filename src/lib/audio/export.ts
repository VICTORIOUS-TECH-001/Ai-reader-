import JSZip from "jszip";
import { db } from "@/lib/db/schema";
import {
  listAnnotations,
  listAudioChunks,
  listAudiobooks,
  listBookmarks,
  listConversations,
  listDocuments,
  listFlashcards,
  listNotes,
  listQuizzes,
  listReadingSessions,
  listVocabulary,
  getPreferences,
  getBinaryAsset,
  putBinaryAsset,
} from "@/lib/db/localStore";
import { encodeWav, concatAudioBuffers, decodeAudio } from "./wav";
import type { Audiobook, AudioManifest, ExportBundle, StoredDocument } from "@/types";

export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15_000);
}

export function safeFilename(value: string): string {
  return value.replace(/[^\p{L}\p{N}._ -]+/gu, "_").slice(0, 100) || "document";
}

export async function buildManifest(job: Audiobook): Promise<AudioManifest> {
  const chunks = await listAudioChunks(job.id);
  return {
    version: 1,
    documentId: job.documentId,
    title: job.title,
    voiceId: job.voiceId,
    language: job.language,
    createdAt: job.createdAt,
    updatedAt: Date.now(),
    sampleRate: chunks.find((chunk) => chunk.sampleRate)?.sampleRate ?? 0,
    settingsHash: chunks[0]?.settingsHash ?? "",
    chunks: chunks.map((chunk) => ({
      id: chunk.id,
      index: chunk.chunkIndex,
      textHash: chunk.textHash,
      durationMs: chunk.durationMs,
      byteLength: chunk.audioBlob?.size,
      sampleRate: chunk.sampleRate,
    })),
  };
}

export async function exportAudioJob(jobId: string): Promise<{ filename: string; hasAudio: boolean }> {
  const job = await db.audiobooks.get(jobId);
  if (!job) throw new Error("Audio job not found");
  const chunks = await listAudioChunks(jobId);
  const manifest = await buildManifest(job);
  const zip = new JSZip();
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));
  zip.file("source.txt", chunks.map((chunk) => `[${chunk.chunkIndex + 1}] ${chunk.text}`).join("\n\n"));
  zip.file(
    "README.txt",
    "Fire Counsel AI Reader audio export\n\n" +
      "manifest.json describes chunk hashes, order, duration and sample rate for resumable generation.\n" +
      "source.txt contains the exact narrated text.\n" +
      "audiobook.wav is included only when audio was synthesized by a capture-capable provider.\n" +
      "Browser SpeechSynthesis output cannot lawfully or technically be captured as PCM by this app; no silent placeholder is exported.\n",
  );
  const audioChunks = chunks.filter((chunk) => chunk.status === "complete" && chunk.audioBlob);
  let hasAudio = false;
  if (audioChunks.length === chunks.length && audioChunks.length > 0) {
    const buffers: Awaited<ReturnType<typeof decodeAudio>>[] = [];
    for (const chunk of audioChunks) {
      buffers.push(await decodeAudio(chunk.audioBlob!));
    }
    const merged = await concatAudioBuffers(buffers);
    if (merged) {
      zip.file("audiobook.wav", encodeWav(merged));
      hasAudio = true;
    }
  }
  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
  const filename = `${safeFilename(job.title)}-audio.zip`;
  download(blob, filename);
  return { filename, hasAudio };
}

export async function exportDocumentText(doc: StoredDocument): Promise<string> {
  const text = doc.fullText || doc.pageText?.join("\n\n") || "";
  download(new Blob([text], { type: "text/plain;charset=utf-8" }), `${safeFilename(doc.title)}.txt`);
  return `${safeFilename(doc.title)}.txt`;
}

export async function exportAnnotations(doc?: StoredDocument): Promise<string> {
  const annotations = await listAnnotations(doc?.id);
  const notes = await listNotes(doc?.id);
  const lines = [
    `# Fire Counsel AI Reader annotations${doc ? ` — ${doc.title}` : ""}`,
    "",
    ...annotations.map(
      (item) => `## ${item.type} · ${item.page ? `p.${item.page}` : "location unknown"}\n\n> ${item.quote}\n\n${item.note ?? ""}`,
    ),
    ...notes.map((note) => `## Note · ${note.title}\n\n${note.content}`),
  ];
  const filename = `${safeFilename(doc?.title ?? "annotations")}-notes.md`;
  download(new Blob([lines.join("\n\n")], { type: "text/markdown;charset=utf-8" }), filename);
  return filename;
}

export async function exportBackup(options: { includeBinaries?: boolean } = {}): Promise<string> {
  const [
    documents,
    annotations,
    bookmarks,
    notes,
    flashcards,
    quizzes,
    conversations,
    vocabulary,
    audiobooks,
    readingSessions,
    preferences,
  ] = await Promise.all([
    listDocuments(true),
    listAnnotations(),
    listBookmarks(),
    listNotes(),
    listFlashcards(),
    listQuizzes(),
    listConversations(),
    listVocabulary(),
    listAudiobooks(),
    listReadingSessions(),
    getPreferences(),
  ]);
  const audioChunks = (
    await db.audioChunks.toArray()
  ).map(({ audioBlob: _audioBlob, audioData: _audioData, ...chunk }) => ({ ...chunk }));
  const bundle: ExportBundle = {
    format: "fc-reader-backup",
    version: 2,
    exportedAt: Date.now(),
    app: "Fire Counsel AI Reader",
    documents,
    annotations,
    bookmarks,
    notes,
    flashcards,
    quizzes,
    quizAttempts: await db.quizAttempts.toArray(),
    conversations,
    vocabulary,
    audiobooks,
    audioChunks,
    readingSessions,
    preferences,
  };
  const zip = new JSZip();
  zip.file("backup.json", JSON.stringify(bundle, null, 2));
  if (options.includeBinaries) {
    for (const doc of documents) {
      const blob = await getBinaryAsset(doc.id);
      if (blob) zip.file(`sources/${safeFilename(doc.title)}-${doc.id}.bin`, blob);
    }
    for (const chunk of await db.audioChunks.toArray()) {
      if (chunk.audioBlob) zip.file(`audio/${chunk.id}.bin`, chunk.audioBlob);
    }
  }
  zip.file(
    "README.txt",
    "Fire Counsel AI Reader backup. backup.json contains local metadata, notes, annotations and SRS state. Sources/audio are included only when 'include original files' is selected. Import restores or keeps duplicates by ID.\n",
  );
  const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
  const filename = `fire-counsel-reader-backup-${new Date().toISOString().slice(0, 10)}.zip`;
  download(blob, filename);
  return filename;
}

export async function importBackup(file: File): Promise<{ imported: number; warnings: string[] }> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const manifest = zip.file("backup.json");
  if (!manifest) throw new Error("Backup is missing backup.json");
  const bundle = JSON.parse(await manifest.async("string")) as ExportBundle;
  if (bundle.format !== "fc-reader-backup") throw new Error("Unrecognized backup format");
  const warnings: string[] = [];
  const tables = [
    [db.documents, bundle.documents],
    [db.annotations, bundle.annotations],
    [db.bookmarks, bundle.bookmarks],
    [db.notes, bundle.notes],
    [db.flashcards, bundle.flashcards],
    [db.quizzes, bundle.quizzes],
    [db.quizAttempts, bundle.quizAttempts],
    [db.conversations, bundle.conversations],
    [db.vocabulary, bundle.vocabulary],
    [db.audiobooks, bundle.audiobooks],
    [db.audioChunks, bundle.audioChunks],
    [db.readingSessions, bundle.readingSessions],
  ] as const;
  let imported = 0;
  await db.transaction(
    "rw",
    [
      db.documents,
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
      db.preferences,
      db.binaryAssets,
    ],
    async () => {
      for (const [table, rows] of tables) {
        for (const row of rows ?? []) {
          const record = row as Record<string, unknown> & { id: string };
          if (!record?.id) continue;
          const existing = await (table as typeof db.documents).get(record.id);
          if (existing) {
            warnings.push(`Kept existing ${record.id}; backup copy was not overwritten.`);
            continue;
          }
          await (table as typeof db.documents).put(record as never);
          imported += 1;
        }
      }
      if (bundle.preferences && !(await db.preferences.get("default"))) {
        await db.preferences.put(bundle.preferences);
      }
      for (const entry of Object.values(zip.files)) {
        if (!entry.name.startsWith("sources/") || entry.dir) continue;
        const id = entry.name.match(/-(doc_[a-z0-9]+)\.bin$/)?.[1];
        if (!id || (await db.binaryAssets.get(id))) continue;
        await putBinaryAsset(id, id, await entry.async("blob"), "source");
      }
    },
  );
  return { imported, warnings };
}
