// Shared, in-memory session for the open document. Heavy PDF.js objects never
// enter React state. Text formats fall back to extracted data or raw bytes.
import type { PDFDocumentProxy } from "pdfjs-dist/types/src/display/api";
import { loadPDF } from "@/lib/pdf/pdfEngine";
import { getBinaryAsset, getDocument, putDocument } from "@/lib/db/localStore";
import type { DocumentChunk, StoredDocument } from "@/types";
import type { DocChunk } from "@/lib/ai/manager";

class DocSession {
  doc: StoredDocument | null = null;
  pdf: PDFDocumentProxy | null = null;
  chunks: DocChunk[] = [];
  pageText: string[] = [];
  fullText = "";
  outline: Array<{ id: string; title: string; level: number; page?: number }> = [];
  private openToken = 0;

  async open(docOrId: StoredDocument | string, password?: string): Promise<StoredDocument> {
    const doc = typeof docOrId === "string" ? await getDocument(docOrId) : docOrId;
    if (!doc) throw new Error("Document not found");
    if (this.doc?.id === doc.id && this.pdf) return this.doc;
    const token = ++this.openToken;
    this.close(false);
    this.doc = doc;
    this.chunks = (doc.chunks ?? []).map((chunk: DocumentChunk) => ({
      text: chunk.text,
      page: chunk.page,
      chapter: chunk.chapter,
      location: chunk.location,
    }));
    this.pageText = doc.pageText ?? [];
    this.fullText = doc.fullText ?? this.pageText.join("\n\n");
    this.outline = (doc.toc ?? []) as DocSession["outline"];

    const blob = await getBinaryAsset(doc.id);
    if (doc.format === "pdf" && blob) {
      const loaded = await loadPDF(await blob.arrayBuffer(), password);
      if (token !== this.openToken) {
        loaded.pdf.destroy();
        throw new DOMException("Superseded", "AbortError");
      }
      this.pdf = loaded.pdf;
      if (!this.pageText.length) this.pageText = loaded.pageText;
      if (!this.chunks.length) {
        this.chunks = loaded.pageText.map((text, index) => ({
          text,
          page: index + 1,
          location: { page: index + 1 },
        }));
      }
      this.fullText = this.pageText.join("\n\n");
      this.outline = loaded.outline.map((item, index) => ({ id: `toc_${index}`, ...item }));
    }
    if (!this.fullText && blob && doc.format !== "epub" && doc.format !== "docx") {
      this.fullText = (await blob.text()).replace(/\r\n?/g, "\n");
      this.pageText = this.fullText.split(/\f/).filter(Boolean);
      if (!this.chunks.length) {
        this.chunks = this.pageText.map((text, index) => ({
          text,
          page: index + 1,
          location: { page: index + 1 },
        }));
      }
    }
    const updated: StoredDocument = {
      ...doc,
      chunks: this.chunks.map((chunk, index) => ({
        text: chunk.text,
        page: chunk.page,
        chapter: chunk.chapter,
        paragraphIndex: index,
        location: chunk.location,
      })),
      pageText: this.pageText,
      fullText: this.fullText,
      toc: this.outline,
      lastOpenedAt: Date.now(),
    };
    await putDocument(updated);
    this.doc = updated;
    return updated;
  }

  async ensureChunks(): Promise<DocChunk[]> {
    if (!this.doc) return [];
    return this.chunks;
  }

  async ensureFullText(): Promise<string> {
    if (!this.doc) return "";
    return this.fullText;
  }

  async page(pageNumber: number) {
    if (!this.pdf) return null;
    return this.pdf.getPage(Math.max(1, Math.min(this.pdf.numPages, pageNumber)));
  }

  get pageCount(): number {
    return this.pdf?.numPages || this.pageText.length || 1;
  }

  close(resetToken = true) {
    this.pdf?.destroy();
    this.pdf = null;
    this.doc = null;
    this.chunks = [];
    this.pageText = [];
    this.fullText = "";
    this.outline = [];
    if (resetToken) this.openToken += 1;
  }
}

export const session = new DocSession();
