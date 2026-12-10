// Secure, typed document import. ZIP-derived content is untrusted: paths are
// validated, external entity expansion is disabled by the browser parser,
// resource budgets are capped, and HTML is sanitized before display.
import JSZip from "jszip";
import createDOMPurify from "dompurify";
import { sha256 } from "@/lib/hash";
import { repairLineWraps, splitSentences, splitWords } from "@/lib/text/tokenizer";
import { loadPDF } from "@/lib/pdf/pdfEngine";
import { getBinaryAsset, getDocument, listDocuments, putBinaryAsset, putDocument } from "@/lib/db/localStore";
import type { DocumentChunk, DocumentFormat, ImportOptions, ImportResult, StoredDocument } from "@/types";

const MAX_FILE_BYTES = 200 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 120 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 1_000;
const MAX_TEXT_BYTES = 24 * 1024 * 1024;

export class DuplicateDocumentError extends Error {
  constructor(public existingId: string, public title: string) {
    super(`A document with this content already exists: ${title}`);
    this.name = "DuplicateDocumentError";
  }
}

export class PasswordRequiredError extends Error {
  constructor() {
    super("This document appears password-protected. Enter its password and retry.");
    this.name = "PasswordRequiredError";
  }
}

const MIME: Record<string, DocumentFormat> = {
  "application/pdf": "pdf",
  "application/epub+zip": "epub",
  "text/plain": "txt",
  "text/markdown": "md",
  "text/x-markdown": "md",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};

function detectFormat(file: File): DocumentFormat {
  const byMime = MIME[file.type.toLowerCase()];
  if (byMime) return byMime;
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf")) return "pdf";
  if (name.endsWith(".epub")) return "epub";
  if (name.endsWith(".txt")) return "txt";
  if (name.endsWith(".md") || name.endsWith(".markdown")) return "md";
  if (name.endsWith(".docx")) return "docx";
  throw new Error(`Unsupported file type: ${file.name}. Supported: PDF, EPUB, TXT, MD, DOCX.`);
}

function safeZipPath(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[a-z]:/i.test(normalized) || normalized.split("/").includes("..")) {
    throw new Error(`Unsafe archive path: ${path}`);
  }
  return normalized;
}

/**
 * Resolve an OPF manifest href to a ZIP entry path. Real-world EPUBs use
 * percent-encoding, fragments and `./`/`../` segments; absolute URLs are not
 * archive entries and resolve to "" so the caller can skip them. Paths that
 * escape the archive root still throw.
 */
function resolveZipHref(href: string, baseDir: string): string {
  const withoutSuffix = href.split("#")[0].split("?")[0];
  if (!withoutSuffix) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(withoutSuffix) || withoutSuffix.startsWith("//")) return "";
  let decoded = withoutSuffix;
  try {
    decoded = decodeURIComponent(withoutSuffix);
  } catch {
    // Not valid percent-encoding; keep the raw href.
  }
  const combined = baseDir ? `${baseDir}/${decoded}` : decoded;
  const segments: string[] = [];
  for (const segment of combined.replace(/\\/g, "/").split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (!segments.length) throw new Error(`Unsafe archive path: ${href}`);
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return safeZipPath(segments.join("/"));
}

function xmlText(xml: string, tag: string): string {
  const match = xml.match(new RegExp(String.raw`<(?:\w+:)?${tag}[^>]*>([\s\S]*?)</(?:\w+:)?${tag}>`, "i"));
  return match?.[1]?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() ?? "";
}

function decodeEntities(text: string): string {
  const textarea = document.createElement("textarea");
  textarea.innerHTML = text;
  return textarea.value;
}

function htmlToText(html: string): string {
  const template = document.createElement("template");
  template.innerHTML = createDOMPurify(window).sanitize(html, {
    ALLOWED_TAGS: [],
    ALLOWED_ATTR: [],
    FORBID_TAGS: ["style", "script", "iframe", "object", "embed", "link"],
  });
  return (template.content.textContent ?? "").replace(/\u00a0/g, " ");
}

function safeDOMParse(xml: string, type: DOMParserSupportedType): Document {
  const doc = new DOMParser().parseFromString(xml, type);
  const error = doc.querySelector("parsererror");
  if (error) throw new Error(`Malformed XML: ${error.textContent?.slice(0, 160) ?? "unknown"}`);
  return doc;
}

function chunksFromText(text: string): { chunks: DocumentChunk[]; fullText: string; pageText: string[] } {
  const normalized = repairLineWraps(text);
  const pages = normalized.split(/\f/).map((page) => page.trim()).filter(Boolean);
  const pageText = pages.length ? pages : [normalized];
  const chunks: DocumentChunk[] = [];
  pageText.forEach((page, pageIndex) => {
    const paragraphs = page.split(/\n{2,}/);
    let offset = 0;
    let buffer = "";
    let paragraphIndex = 0;
    for (const paragraph of paragraphs) {
      const clean = paragraph.replace(/\s+/g, " ").trim();
      if (!clean) continue;
      for (const sentence of splitSentences(clean)) {
        if (buffer.length + sentence.length > 1_400 && buffer) {
          chunks.push({
            text: buffer,
            page: pageIndex + 1,
            paragraphIndex,
            offset,
            location: { page: pageIndex + 1 },
          });
          buffer = "";
        }
        buffer += `${buffer ? " " : ""}${sentence}`;
      }
      offset += clean.length + 2;
      paragraphIndex += 1;
    }
    if (buffer) {
      chunks.push({ text: buffer, page: pageIndex + 1, paragraphIndex, offset, location: { page: pageIndex + 1 } });
    }
  });
  return { chunks, fullText: normalized, pageText };
}

async function readZipBudgeted(file: File): Promise<JSZip> {
  if (file.size > MAX_FILE_BYTES) throw new Error("Archive is larger than 200 MB");
  const zip = await JSZip.loadAsync(await file.arrayBuffer(), { checkCRC32: true });
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  if (entries.length > MAX_ZIP_ENTRIES) throw new Error("Archive contains too many files");
  let total = 0;
  for (const entry of entries) {
    safeZipPath(entry.name);
    const size = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
    total += size;
    if (total > MAX_UNCOMPRESSED_BYTES) throw new Error("Archive expands beyond the safe 120 MB limit");
  }
  return zip;
}

async function importEPUB(file: File): Promise<{
  chunks: DocumentChunk[];
  fullText: string;
  pageText: string[];
  chapters: Array<{ id: string; title: string; href?: string }>;
  metadata: Record<string, unknown>;
  cover?: string;
}> {
  const zip = await readZipBudgeted(file);
  const containerFile = zip.file("META-INF/container.xml");
  if (!containerFile) throw new Error("EPUB is missing META-INF/container.xml");
  const container = safeDOMParse(await containerFile.async("string"), "application/xml");
  const opfPath = container.querySelector("rootfile")?.getAttribute("full-path");
  if (!opfPath) throw new Error("EPUB container has no rootfile");
  const resolvedOpfPath = resolveZipHref(opfPath, "");
  if (!resolvedOpfPath) throw new Error("EPUB container has an invalid rootfile path");
  const opfFile = zip.file(resolvedOpfPath);
  if (!opfFile) throw new Error("EPUB OPF file is missing");
  const opfText = await opfFile.async("string");
  const opf = safeDOMParse(opfText, "application/xml");
  const metadata = {
    title: xmlText(opfText, "title") || file.name,
    author: xmlText(opfText, "creator"),
    language: xmlText(opfText, "language"),
    publisher: xmlText(opfText, "publisher"),
    description: xmlText(opfText, "description"),
  };
  const base = resolvedOpfPath.split("/").slice(0, -1).join("/");
  const manifest = new Map<string, string>();
  for (const node of Array.from(opf.getElementsByTagName("*"))) {
    if (node.localName === "item") {
      const id = node.getAttribute("id");
      const href = node.getAttribute("href");
      if (id && href) {
        const resolved = resolveZipHref(href, base);
        if (resolved) manifest.set(id, resolved);
      }
    }
  }
  const spine = Array.from(opf.getElementsByTagName("*"))
    .filter((node) => node.localName === "itemref")
    .map((node) => manifest.get(node.getAttribute("idref") ?? ""))
    .filter((value): value is string => Boolean(value))
    .slice(0, MAX_ZIP_ENTRIES);
  const chapters: Array<{ id: string; title: string; href?: string }> = [];
  const chapterTexts: string[] = [];
  for (let index = 0; index < spine.length; index++) {
    const path = spine[index];
    const entry = zip.file(path);
    if (!entry) continue;
    const raw = await entry.async("string");
    const parsed = safeDOMParse(raw, "application/xhtml+xml");
    const title =
      parsed.querySelector("h1,h2,h3,title")?.textContent?.trim() ||
      `Chapter ${index + 1}`;
    const text = repairLineWraps(htmlToText(parsed.body?.innerHTML ?? raw));
    chapters.push({ id: `ch_${index}`, title, href: path });
    chapterTexts.push(`\n\n${title}\n\n${text}`);
  }
  if (!chapterTexts.length) throw new Error("EPUB spine contains no readable chapters");
  const fullText = chapterTexts.join("\n\n").trim();
  const { chunks, pageText } = chunksFromText(fullText);
  return { chunks, fullText, pageText, chapters, metadata };
}

async function importDOCX(file: File): Promise<{
  chunks: DocumentChunk[];
  fullText: string;
  pageText: string[];
  chapters: Array<{ id: string; title: string }>;
  metadata: Record<string, unknown>;
}> {
  const zip = await readZipBudgeted(file);
  const documentFile = zip.file("word/document.xml");
  if (!documentFile) throw new Error("DOCX is missing word/document.xml");
  const xml = await documentFile.async("string");
  const parsed = safeDOMParse(xml, "application/xml");
  const paragraphs: string[] = [];
  const chapters: Array<{ id: string; title: string }> = [];
  const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  for (const paragraph of Array.from(parsed.getElementsByTagNameNS(ns, "p"))) {
    const texts = Array.from(paragraph.getElementsByTagNameNS(ns, "t"))
      .map((node) => node.textContent ?? "")
      .join("");
    const clean = texts.replace(/\s+/g, " ").trim();
    if (!clean) continue;
    const heading = paragraph.getElementsByTagNameNS(ns, "pStyle")[0]?.getAttribute("w:val") ?? "";
    if (/^heading/i.test(heading)) chapters.push({ id: `ch_${chapters.length}`, title: clean });
    paragraphs.push(clean);
  }
  if (!paragraphs.length) throw new Error("DOCX contains no readable text");
  const fullText = paragraphs.join("\n\n");
  const { chunks, pageText } = chunksFromText(fullText);
  const coreFile = zip.file("docProps/core.xml");
  const coreText = coreFile ? await coreFile.async("string") : "";
  return {
    chunks,
    fullText,
    pageText,
    chapters,
    metadata: {
      title: xmlText(coreText, "title") || file.name.replace(/\.docx$/i, ""),
      author: xmlText(coreText, "creator"),
      subject: xmlText(coreText, "subject"),
    },
  };
}

async function importPDF(file: File, password?: string): Promise<{
  chunks: DocumentChunk[];
  fullText: string;
  pageText: string[];
  chapters: Array<{ id: string; title: string; page?: number }>;
  metadata: Record<string, unknown>;
  outline: Array<{ id: string; title: string; level: number; page?: number }>;
}> {
  const loaded = await loadPDF(await file.arrayBuffer(), password).catch((error: Error) => {
    if (/password|encrypted/i.test(error.message)) throw new PasswordRequiredError();
    throw error;
  });
  loaded.pdf.destroy();
  return {
    chunks: loaded.chunks,
    fullText: loaded.pageText.join("\n\n"),
    pageText: loaded.pageText,
    chapters: loaded.outline
      .filter((item) => item.level === 0 && item.page)
      .map((item, index) => ({ id: `ch_${index}`, title: item.title, page: item.page })),
    metadata: {
      title: (loaded.metadata.Title as string) || file.name.replace(/\.pdf$/i, ""),
      author: loaded.metadata.Author as string,
      subject: loaded.metadata.Subject as string,
      pageCount: loaded.pageText.length,
    },
    outline: loaded.outline.map((item, index) => ({ id: `toc_${index}`, ...item })),
  };
}

function makeDocument(
  file: File,
  format: DocumentFormat,
  hash: string,
  content: {
    chunks: DocumentChunk[];
    fullText: string;
    pageText: string[];
    chapters?: Array<{ id: string; title: string; href?: string; page?: number }>;
    metadata: Record<string, unknown>;
    cover?: string;
    toc?: Array<{ id: string; title: string; level: number; page?: number }>;
  },
): StoredDocument {
  const now = Date.now();
  return {
    id: `doc_${hash.slice(0, 20)}`,
    title: (content.metadata.title as string) || file.name.replace(/\.[^.]+$/, ""),
    format,
    size: file.size,
    hash,
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now,
    metadata: {
      ...content.metadata,
      language: (content.metadata.language as string) || "en",
      pageCount: content.pageText.length,
      wordCount: splitWords(content.fullText).length,
    },
    status: "ready",
    sourceName: file.name,
    mimeType: file.type || "application/octet-stream",
    progress: { percentage: 0, location: {}, updatedAt: now },
    chunks: content.chunks,
    chapters: content.chapters,
    fullText: content.fullText,
    pageText: content.pageText,
    toc: content.toc,
    cover: content.cover,
    favorites: false,
    toRead: false,
    haveRead: false,
    authors: (content.metadata.author as string | undefined)
      ? [(content.metadata.author as string)]
      : [],
    series: (content.metadata.series as string | undefined) ?? "",
    seriesIndex: content.metadata.seriesIndex as number | undefined,
    folder: undefined,
    collectionIds: [],
  };
}

export async function importDocument(file: File, options: ImportOptions = {}): Promise<ImportResult> {
  if (!(file instanceof File)) throw new Error("Expected a File");
  const format = detectFormat(file);
  if (file.size === 0) throw new Error("The file is empty");
  if (format !== "pdf" && format !== "epub" && format !== "docx" && file.size > MAX_TEXT_BYTES) {
    throw new Error("Text file is larger than the safe 24 MB limit");
  }
  if (format === "pdf" && file.size > MAX_FILE_BYTES) throw new Error("PDF is larger than 200 MB");

  const buffer = await file.arrayBuffer().catch(() => new ArrayBuffer(0));
  const hash = await sha256(buffer);
  const allDocuments = await listDocuments();
  const existing =
    (options.replaceId ? allDocuments.find((doc) => doc.id === options.replaceId) : undefined) ??
    allDocuments.find((doc) => doc.hash === hash);
  const action = options.duplicateAction ?? "ask";
  if (existing && action === "ask") throw new DuplicateDocumentError(existing.id, existing.title);
  if (existing && action === "skip") return { document: existing, warnings: ["Duplicate import skipped."] };

  let parsed: Parameters<typeof makeDocument>[3];
  const warnings: string[] = [];
  if (format === "pdf") {
    parsed = await importPDF(file, options.password);
    if (!parsed.chunks.length) warnings.push("No selectable PDF text was found; OCR is not enabled.");
  } else if (format === "epub") {
    parsed = await importEPUB(file);
  } else if (format === "docx") {
    parsed = await importDOCX(file);
  } else {
    const text = repairLineWraps(new TextDecoder("utf-8", { fatal: false }).decode(buffer));
    if (!text.trim()) throw new Error("The file contains no text");
    parsed = {
      ...chunksFromText(text),
      metadata: { title: file.name.replace(/\.[^.]+$/, "") },
      chapters: format === "md" ? Array.from(text.matchAll(/^#{1,3}\s+(.+)$/gm)).map((match, index) => ({ id: `ch_${index}`, title: match[1] })) : [],
    };
  }

  const uniqueSuffix =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  const id =
    existing && action === "replace"
      ? existing.id
      : existing && action === "keep-both"
        ? `doc_${hash.slice(0, 12)}_${uniqueSuffix}`
        : `doc_${hash.slice(0, 20)}`;
  const doc = makeDocument(file, format, hash, parsed);
  doc.id = id;
  if (existing?.progress) doc.progress = existing.progress;
  await putBinaryAsset(id, id, new Blob([buffer], { type: file.type || "application/octet-stream" }), "source");
  await putDocument(doc);
  return {
    document: doc,
    duplicateOf: existing?.id,
    replaced: existing && action === "replace" ? true : undefined,
    warnings,
  };
}

export async function getDocumentBlob(id: string): Promise<Blob | undefined> {
  return getBinaryAsset(id);
}

export async function reopenDocument(id: string, password?: string): Promise<ArrayBuffer | undefined> {
  const blob = await getBinaryAsset(id);
  if (!blob) return undefined;
  const doc = await getDocument(id);
  if (!doc) return undefined;
  const buffer = await blob.arrayBuffer();
  if (doc.format === "pdf") {
    // Validate the password without keeping a second PDF document alive.
    const check = await loadPDF(buffer.slice(0), password).catch((error: Error) => {
      if (/password|encrypted/i.test(error.message)) throw new PasswordRequiredError();
      throw error;
    });
    check.pdf.destroy();
  }
  return buffer;
}

export function decodeHTMLEntities(value: string): string {
  return decodeEntities(value);
}
