// Optional Neon metadata sync through the server-side Worker.
// No database URL, provider key, or sync token is available to browser code.
// Only metadata fields cross the wire: extracted text (fullText/pageText/
// chunks/…) and derived payloads never leave this device — that is the
// documented privacy boundary in README/DATA_FLOW.
import type { StoredDocument, StudyNote } from "@/types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "");

export interface SyncHealth {
  ok: boolean;
  database: boolean;
  sync: boolean;
  authenticated: boolean;
  ai: boolean;
  aiProvider: string;
  tts: boolean;
  time: number;
  admin?: boolean;
  rag?: boolean;
  ragConfigKey?: string;
  adminStudio?: string;
}

export interface SyncedProgressItem {
  documentId: string;
  page?: number;
  chapter?: string;
  cfiOrOffset?: string;
  percentage: number;
  location?: Record<string, unknown>;
  updatedAt?: number;
}

export interface SyncResult {
  ok: boolean;
  pushed?: number;
  pulled?: number;
  documents?: StoredDocument[];
  notes?: StudyNote[];
  progress?: SyncedProgressItem[];
  /** Keyset cursor for the next page; 0/undefined when there is none. */
  nextSince?: number;
  hasMore?: boolean;
  error?: string;
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
}

function errorMessage(prefix: string, error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error);
  return detail.startsWith(prefix) ? detail : `${prefix}: ${detail}`;
}

/** Extracted text and derived payloads must never be synced. */
const HEAVY_DOCUMENT_KEYS = ["fullText", "pageText", "chunks", "chapters", "toc", "cover", "error"] as const;

const SYNC_DOCUMENT_FIELDS = [
  "id",
  "title",
  "format",
  "size",
  "hash",
  "createdAt",
  "updatedAt",
  "lastOpenedAt",
  "metadata",
  "status",
  "sourceName",
  "mimeType",
  "progress",
  "favorites",
  "toRead",
  "haveRead",
  "authors",
  "series",
  "seriesIndex",
  "folder",
  "collectionIds",
  "deletedAt",
] as const;

function stripHeavyFields(value: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = { ...value };
  for (const key of HEAVY_DOCUMENT_KEYS) delete clean[key];
  return clean;
}

function toSyncDocument(doc: StoredDocument): Record<string, unknown> {
  const source = doc as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const field of SYNC_DOCUMENT_FIELDS) out[field] = source[field];
  return out;
}

/** Split items so each serialized request stays comfortably below server limits. */
function chunkBySize<T>(items: T[], serialize: (item: T) => unknown, maxBytes = 200_000, maxCount = 200): T[][] {
  const batches: T[][] = [];
  let current: T[] = [];
  let currentBytes = 2;
  for (const item of items) {
    const size = JSON.stringify(serialize(item)).length + 1;
    if (current.length && (current.length >= maxCount || currentBytes + size > maxBytes)) {
      batches.push(current);
      current = [];
      currentBytes = 2;
    }
    current.push(item);
    currentBytes += size;
  }
  if (current.length) batches.push(current);
  return batches;
}

export async function connectSync(token: string, owner: string): Promise<SyncResult> {
  try {
    const response = await request("/session", { method: "POST", body: JSON.stringify({ token, ownerId: owner }) });
    if (!response.ok) return { ok: false, error: `Connection returned ${response.status}` };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage("Connection failed", error) };
  }
}

export async function disconnectSync(): Promise<SyncResult> {
  try {
    const response = await request("/session", { method: "DELETE" });
    if (!response.ok) return { ok: false, error: `Disconnect returned ${response.status}` };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage("Disconnect failed", error) };
  }
}

export async function checkSyncHealth(): Promise<SyncHealth | null> {
  try {
    const response = await request("/health");
    if (!response.ok) return null;
    return (await response.json()) as SyncHealth;
  } catch {
    return null;
  }
}

export async function pushDocuments(docs: StoredDocument[]): Promise<SyncResult> {
  let pushed = 0;
  for (const batch of chunkBySize(docs, toSyncDocument)) {
    try {
      const response = await request("/sync/documents", {
        method: "POST",
        body: JSON.stringify({ documents: batch.map(toSyncDocument) }),
      });
      if (!response.ok) return { ok: false, error: `Sync returned ${response.status}` };
      const data = (await response.json()) as { pushed?: number };
      pushed += data.pushed ?? 0;
    } catch (error) {
      return { ok: false, error: errorMessage("Sync failed", error) };
    }
  }
  return { ok: true, pushed };
}

/** Pull one page of documents. Pass nextSince from the previous page to continue. */
export async function pullDocuments(sinceMs = 0): Promise<SyncResult> {
  try {
    const response = await request(`/sync/documents?since=${encodeURIComponent(String(sinceMs))}`);
    if (!response.ok) return { ok: false, error: `Sync returned ${response.status}` };
    const data = (await response.json()) as {
      documents?: Array<Record<string, unknown>>;
      nextSince?: number;
      hasMore?: boolean;
    };
    const documents = (data.documents ?? []).map(
      (raw) => stripHeavyFields(raw) as unknown as StoredDocument,
    );
    return {
      ok: true,
      pulled: documents.length,
      documents,
      nextSince: data.nextSince ?? 0,
      hasMore: data.hasMore ?? false,
    };
  } catch (error) {
    return { ok: false, error: errorMessage("Pull failed", error) };
  }
}

/** Pull one page of study notes (local copies win for ids that already exist). */
export async function pullNotes(sinceMs = 0): Promise<SyncResult> {
  try {
    const response = await request(`/sync/notes?since=${encodeURIComponent(String(sinceMs))}`);
    if (!response.ok) return { ok: false, error: `Sync returned ${response.status}` };
    const data = (await response.json()) as {
      notes?: Array<Partial<StudyNote> & { id: string; title: string }>;
      nextSince?: number;
      hasMore?: boolean;
    };
    const notes = (data.notes ?? []).map((raw) => ({
      ...raw,
      content: raw.content ?? "",
      type: (raw.type ?? "manual") as StudyNote["type"],
      tags: Array.isArray(raw.tags) ? raw.tags : [],
      createdAt: raw.createdAt ?? Date.now(),
      updatedAt: raw.updatedAt ?? Date.now(),
    })) as StudyNote[];
    return { ok: true, pulled: notes.length, notes, nextSince: data.nextSince ?? 0, hasMore: data.hasMore ?? false };
  } catch (error) {
    return { ok: false, error: errorMessage("Pull failed", error) };
  }
}

/** Pull one page of reading progress rows. */
export async function pullProgress(sinceMs = 0): Promise<SyncResult> {
  try {
    const response = await request(`/sync/progress?since=${encodeURIComponent(String(sinceMs))}`);
    if (!response.ok) return { ok: false, error: `Sync returned ${response.status}` };
    const data = (await response.json()) as {
      items?: SyncedProgressItem[];
      nextSince?: number;
      hasMore?: boolean;
    };
    return {
      ok: true,
      pulled: data.items?.length ?? 0,
      progress: data.items ?? [],
      nextSince: data.nextSince ?? 0,
      hasMore: data.hasMore ?? false,
    };
  } catch (error) {
    return { ok: false, error: errorMessage("Pull failed", error) };
  }
}

/** Push one progress row (kept for compatibility). */
export async function pushProgress(payload: {
  documentId: string;
  page?: number;
  chapter?: string;
  percentage: number;
  location?: Record<string, unknown>;
}): Promise<SyncResult> {
  try {
    const response = await request("/sync/progress", { method: "PUT", body: JSON.stringify(payload) });
    if (!response.ok) return { ok: false, error: `Sync returned ${response.status}` };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage("Sync failed", error) };
  }
}

/** Push progress for many documents in bounded batch requests. */
export async function pushProgressItems(items: SyncedProgressItem[]): Promise<SyncResult> {
  let pushed = 0;
  for (const batch of chunkBySize(items, (item) => item, 200_000, 200)) {
    try {
      const response = await request("/sync/progress", { method: "PUT", body: JSON.stringify({ items: batch }) });
      if (!response.ok) return { ok: false, error: `Sync returned ${response.status}` };
      const data = (await response.json()) as { pushed?: number };
      pushed += data.pushed ?? 0;
    } catch (error) {
      return { ok: false, error: errorMessage("Sync failed", error) };
    }
  }
  return { ok: true, pushed };
}

export async function pushNotes(notes: StudyNote[]): Promise<SyncResult> {
  let pushed = 0;
  for (const batch of chunkBySize(notes, (note) => note, 200_000, 100)) {
    try {
      const response = await request("/sync/notes", { method: "POST", body: JSON.stringify({ notes: batch }) });
      if (!response.ok) return { ok: false, error: `Sync returned ${response.status}` };
      const data = (await response.json()) as { pushed?: number };
      pushed += data.pushed ?? 0;
    } catch (error) {
      return { ok: false, error: errorMessage("Sync failed", error) };
    }
  }
  return { ok: true, pushed };
}

export const neonSchemaSql = "See db/migrations/0001_init.sql and db/migrations/0002_rag_admin.sql";
