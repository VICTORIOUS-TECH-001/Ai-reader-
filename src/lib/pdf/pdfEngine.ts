import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { PDFDocumentProxy, PDFPageProxy, RenderTask, TextContent } from "pdfjs-dist/types/src/display/api";
import type { PageViewport } from "pdfjs-dist/types/src/display/display_utils";
import type { DocumentChunk } from "@/types";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export interface PDFLoadResult {
  pdf: PDFDocumentProxy;
  pageText: string[];
  chunks: DocumentChunk[];
  metadata: Record<string, unknown>;
  outline: Array<{ title: string; page?: number; level: number }>;
}

export interface RenderedPDFPage {
  viewport: PageViewport;
  textContent: TextContent;
  cancel: () => void;
}

export async function loadPDF(data: ArrayBuffer, password?: string): Promise<PDFLoadResult> {
  const task = pdfjs.getDocument({
    data: new Uint8Array(data.slice(0)),
    password: password || undefined,
    isEvalSupported: false,
    disableFontFace: false,
    useSystemFonts: true,
  });
  const pdf = await task.promise;
  const metadata = (await pdf.getMetadata().catch(() => ({ info: {}, metadata: null }))) as {
    info?: Record<string, unknown>;
  };
  const pageText: string[] = [];
  const chunks: DocumentChunk[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    pageText.push(text);
    if (text) {
      chunks.push({
        text,
        page: pageNumber,
        location: { page: pageNumber, percentage: (pageNumber / pdf.numPages) * 100 },
      });
    }
    page.cleanup();
  }
  let outline: PDFLoadResult["outline"] = [];
  try {
    const raw = await pdf.getOutline();
    const walk = async (items: typeof raw, level = 0): Promise<PDFLoadResult["outline"]> => {
      const output: PDFLoadResult["outline"] = [];
      for (const item of items) {
        let page: number | undefined;
        if (typeof item.dest === "string") {
          const ref = await pdf.getDestination(item.dest);
          if (ref?.[0]) {
            const index = await pdf.getPageIndex(ref[0] as never);
            page = index + 1;
          }
        } else if (Array.isArray(item.dest)) {
          const index = await pdf.getPageIndex(item.dest[0] as never);
          page = index + 1;
        }
        output.push({ title: item.title, page, level });
        if (item.items?.length) output.push(...(await walk(item.items, level + 1)));
      }
      return output;
    };
    outline = await walk(raw);
  } catch {
    outline = [];
  }
  return { pdf, pageText, chunks, metadata: metadata.info ?? {}, outline };
}

export async function renderPDFPage(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  textContainer: HTMLElement,
  scale: number,
  signal?: AbortSignal,
): Promise<RenderedPDFPage> {
  const viewport = page.getViewport({ scale });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(viewport.width * dpr);
  canvas.height = Math.floor(viewport.height * dpr);
  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas 2D is not supported");
  const renderTask: RenderTask = page.render({
    canvasContext: ctx,
    viewport,
    transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
    background: "#ffffff",
  });
  const textContent = await page.getTextContent();
  if (signal?.aborted) {
    renderTask.cancel();
    throw new DOMException("Aborted", "AbortError");
  }
  const layer = new pdfjs.TextLayer({ textContentSource: textContent, container: textContainer, viewport });
  await layer.render();
  const cancel = () => {
    renderTask.cancel();
    layer.cancel();
  };
  signal?.addEventListener("abort", cancel, { once: true });
  return { viewport, textContent, cancel };
}

export function searchPDFPage(textContent: TextContent, query: string): Array<{ itemIndex: number; start: number; end: number }> {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const results: Array<{ itemIndex: number; start: number; end: number }> = [];
  textContent.items.forEach((item, itemIndex) => {
    if (!("str" in item)) return;
    const haystack = item.str.toLowerCase();
    let from = 0;
    while (from < haystack.length) {
      const index = haystack.indexOf(needle, from);
      if (index < 0) break;
      results.push({ itemIndex, start: index, end: index + needle.length });
      from = index + Math.max(1, needle.length);
    }
  });
  return results;
}
