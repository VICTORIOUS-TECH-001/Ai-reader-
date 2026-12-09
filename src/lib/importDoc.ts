// Import pipeline: take a user file, validate it, store the binary in IndexedDB,
// extract lightweight metadata, detect duplicates by content hash, and persist a
// StoredDocument row. PDFs are opened with PdfReader to capture page counts and
// title; plain-text formats are read directly.

import { PdfReader } from "@/lib/pdf/pdfEngine";
import { putBlob, putDocument, findByHash } from "@/lib/db/localStore";
import { sha256Hex } from "@/lib/text/hash";
import type { DocFormat, StoredDocument } from "@/types";

const MAX_BYTES = 200 * 1024 * 1024; // 200 MB guard

function detectFormat(filename: string, mime: string): DocFormat | null {
  const ext = filename.split(".").pop()?.toLowerCase();
  if (ext === "pdf" || mime === "application/pdf") return "pdf";
  if (ext === "txt" || mime === "text/plain") return "txt";
  if (ext === "md" || mime === "text/markdown") return "md";
  if (ext === "epub") return "epub";
  if (ext === "docx" || mime.includes("word")) return "docx";
  return null;
}

export interface ImportResult {
  doc: StoredDocument;
  duplicate: boolean;
  existing?: StoredDocument;
}

export async function importFile(file: File): Promise<ImportResult> {
  if (file.size > MAX_BYTES) throw new Error("File exceeds the 200 MB limit.");
  const format = detectFormat(file.name, file.type);
  if (!format) throw new Error(`Unsupported file type: ${file.name}`);
  if (format === "epub" || format === "docx") {
    throw new Error(
      `${format.toUpperCase()} import is scaffolded but not enabled in this build. PDF, TXT and MD are supported.`,
    );
  }

  const buffer = await file.arrayBuffer();
  const hash = await sha256Hex(buffer);
  const existing = await findByHash(hash);
  if (existing) {
    return { doc: existing, duplicate: true, existing };
  }

  const key = `doc:${hash}`;
  const now = Date.now();
  const doc: StoredDocument = {
    id: `doc_${crypto.randomUUID().slice(0, 8)}`,
    hash,
    title: file.name.replace(/\.[^.]+$/, ""),
    filename: file.name,
    format,
    mimeType: file.type || "application/octet-stream",
    size: file.size,
    addedAt: now,
    updatedAt: now,
    collectionIds: [],
    favourite: false,
    readingProgressPct: 0,
    status: "processing",
  };

  await putBlob(key, new Blob([buffer], { type: file.type || "application/octet-stream" }), file.type || "application/octet-stream");
  doc.blobKey = key;

  if (format === "pdf") {
    try {
      const reader = new PdfReader();
      await reader.load(buffer.slice(0));
      doc.totalPages = reader.numPages;
      if (reader.title && reader.title !== "Untitled") doc.title = reader.title;
      doc.author = reader.author;
      // Approximate word count from the first few pages (cheap, bounded cost).
      let words = 0;
      const probe = Math.min(reader.numPages, 5);
      for (let n = 1; n <= probe; n++) {
        const t = await reader.getPageText(n);
        words += t.split(/\s+/).length;
      }
      doc.totalWords = Math.round((words / probe) * reader.numPages);
      reader.destroy();
    } catch (e) {
      doc.status = "error";
      doc.error = String(e);
    }
  } else {
    const text = await file.text();
    doc.totalWords = text.split(/\s+/).length;
  }
  doc.status = doc.status === "error" ? "error" : "ready";
  await putDocument(doc);
  return { doc, duplicate: false };
}
