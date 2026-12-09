// PDF rendering & extraction engine built on pdf.js (Mozilla PDF.js).
//
// Responsibilities:
//   - Render crisp canvas pages (lazy, one at a time).
//   - Extract text per page with a reasonable reading-order reconstruction.
//   - Build document chunks for search, AI grounding and TTS.
//   - Provide outline/TOC and in-document search.
//   - Detect password-protected files and surface a password prompt path.
//
// We DO NOT reimplement a PDF renderer — PDF.js is the rendering component; this
// module is the application-level wrapper around it (per the master prompt).

import * as pdfjsLib from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { DocChunk } from "@/lib/ai/manager";

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export interface SearchHit {
  page: number;
  snippet: string;
}

export interface OutlineItem {
  title: string;
  page?: number;
  depth: number;
}

export class PdfReader {
  private pdf: pdfjsLib.PDFDocumentProxy | null = null;
  numPages = 0;
  title = "Untitled";
  author?: string;

  /** Load a PDF from bytes. Optionally supply a password for encrypted files. */
  async load(
    data: ArrayBuffer,
    opts: { password?: string } = {},
  ): Promise<void> {
    // getDocument detaches the buffer; pass a copy so the caller keeps the bytes.
    const loadingTask = pdfjsLib.getDocument({
      data: data.slice(0),
      password: opts.password,
    });
    this.pdf = await loadingTask.promise;
    this.numPages = this.pdf.numPages;
    try {
      const meta = await this.pdf.getMetadata();
      const info = (meta.info ?? {}) as Record<string, string>;
      this.title = info.Title || this.title;
      this.author = info.Author;
    } catch {
      /* metadata is best-effort */
    }
  }

  async getOutline(): Promise<OutlineItem[]> {
    if (!this.pdf) return [];
    const outline = await this.pdf.getOutline();
    if (!outline) return [];
    const out: OutlineItem[] = [];
    const walk = async (items: any[], depth: number) => {
      for (const it of items) {
        let page: number | undefined;
        try {
          const dest = await this.resolveDest(it.dest);
          page = dest;
        } catch {
          /* ignore */
        }
        out.push({ title: it.title || "—", page, depth });
        if (it.items?.length) await walk(it.items, depth + 1);
      }
    };
    await walk(outline, 0);
    return out;
  }

  private async resolveDest(dest: unknown): Promise<number | undefined> {
    const pdf = this.pdf as any;
    if (!pdf || !dest) return undefined;
    const d: any = Array.isArray(dest) ? dest : await pdf.getDestination(dest as string);
    if (!d || !d[0]) return undefined;
    const ref = typeof d[0] === "string" ? d[0] : d[0];
    try {
      const pageProxy = await pdf.getPageIndex(ref);
      return pageProxy + 1;
    } catch {
      return undefined;
    }
  }

  /** Render page `n` (1-based) onto a canvas at the given scale. */
  async renderPage(canvas: HTMLCanvasElement, n: number, scale: number): Promise<void> {
    if (!this.pdf) throw new Error("PDF not loaded");
    const page = await this.pdf.getPage(n);
    const viewport = page.getViewport({ scale });
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    await page.render({ canvasContext: ctx, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined }).promise;
  }

  /** Extract text for a single page with basic reading-order reconstruction. */
  async getPageText(n: number): Promise<string> {
    if (!this.pdf) throw new Error("PDF not loaded");
    const page = await this.pdf.getPage(n);
    const content = await page.getTextContent();
    // Group items into lines by their baseline (transform[5]).
    const lines = new Map<number, { str: string; x: number }[]>();
    for (const item of content.items as any[]) {
      if (!("str" in item)) continue;
      const y = Math.round(item.transform[5]);
      const x = item.transform[4];
      if (!lines.has(y)) lines.set(y, []);
      lines.get(y)!.push({ str: item.str, x });
    }
    const ordered = [...lines.entries()].sort((a, b) => b[0] - a[0]); // top to bottom
    const text = ordered
      .map(([, words]) =>
        words
          .sort((a, b) => a.x - b.x)
          .map((w) => w.str)
          .join(" "),
      )
      .join("\n");
    return text.replace(/\s+\n/g, "\n").replace(/[ \t]{2,}/g, " ").trim();
  }

  /** All pages as document chunks for search / AI / TTS. */
  async extractChunks(): Promise<DocChunk[]> {
    const chunks: DocChunk[] = [];
    for (let n = 1; n <= this.numPages; n++) {
      const text = await this.getPageText(n);
      if (text) chunks.push({ text, page: n, location: { page: n } });
    }
    return chunks;
  }

  async fullText(): Promise<string> {
    const chunks = await this.extractChunks();
    return chunks.map((c) => c.text).join("\n\n");
  }

  async search(term: string, maxHits = 50): Promise<SearchHit[]> {
    const q = term.toLowerCase();
    const hits: SearchHit[] = [];
    for (let n = 1; n <= this.numPages; n++) {
      const text = await this.getPageText(n);
      const idx = text.toLowerCase().indexOf(q);
      if (idx >= 0) {
        const start = Math.max(0, idx - 40);
        const snippet = text.slice(start, idx + term.length + 40).replace(/\s+/g, " ");
        hits.push({ page: n, snippet });
        if (hits.length >= maxHits) break;
      }
    }
    return hits;
  }

  destroy() {
    void this.pdf?.destroy();
    this.pdf = null;
  }
}
