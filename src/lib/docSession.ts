// In-memory session for the currently open document: holds the PDF reader, its
// extracted text chunks, and any audiobook segments produced during the session.
// This keeps heavy objects out of React state and lets Reader / Listen / AI views
// share one parse.

import { PdfReader, type OutlineItem } from "@/lib/pdf/pdfEngine";
import type { DocChunk } from "@/lib/ai/manager";
import type { StoredDocument } from "@/types";
import { getBlob } from "@/lib/db/localStore";

class DocSession {
  doc: StoredDocument | null = null;
  reader: PdfReader | null = null;
  outline: OutlineItem[] = [];
  private chunksPromise: Promise<DocChunk[]> | null = null;
  private fullTextPromise: Promise<string> | null = null;

  async open(doc: StoredDocument): Promise<void> {
    if (this.doc?.id === doc.id && this.reader) return;
    this.reader?.destroy();
    this.reader = null;
    this.chunksPromise = null;
    this.fullTextPromise = null;
    this.outline = [];
    this.doc = doc;

    if (doc.format !== "pdf") return; // text formats handled inline
    const blob = await getBlob(doc.blobKey!);
    if (!blob) throw new Error("Document blob not found");
    const buf = await blob.arrayBuffer();
    const reader = new PdfReader();
    await reader.load(buf);
    this.reader = reader;
    try {
      this.outline = await reader.getOutline();
    } catch {
      this.outline = [];
    }
  }

  async ensureChunks(): Promise<DocChunk[]> {
    if (!this.reader) return [];
    if (!this.chunksPromise) this.chunksPromise = this.reader.extractChunks();
    return this.chunksPromise;
  }

  async ensureFullText(): Promise<string> {
    if (!this.reader) {
      // text documents: read the stored blob as text
      if (this.doc?.blobKey) {
        const blob = await getBlob(this.doc.blobKey);
        return blob ? await blob.text() : "";
      }
      return "";
    }
    if (!this.fullTextPromise) this.fullTextPromise = this.reader.fullText();
    return this.fullTextPromise;
  }

  close() {
    this.reader?.destroy();
    this.reader = null;
    this.doc = null;
    this.chunksPromise = null;
    this.fullTextPromise = null;
  }
}

export const session = new DocSession();
