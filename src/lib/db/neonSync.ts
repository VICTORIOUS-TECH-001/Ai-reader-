// Optional Neon metadata sync through the server-side Worker.
// No database URL, provider key, or sync token is available to browser code.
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

export interface SyncResult {
  ok: boolean;
  pushed?: number;
  pulled?: number;
  documents?: StoredDocument[];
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

export async function connectSync(token: string, owner: string): Promise<SyncResult> {
  try {
    const response = await request("/session", { method: "POST", body: JSON.stringify({ token, ownerId: owner }) });
    if (!response.ok) return { ok: false, error: `Connection returned ${response.status}` };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function disconnectSync(): Promise<SyncResult> {
  try {
    const response = await request("/session", { method: "DELETE" });
    if (!response.ok) return { ok: false, error: `Disconnect returned ${response.status}` };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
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
  try {
    const response = await request("/sync/documents", {
      method: "POST",
      body: JSON.stringify({
        documents: docs.map((doc) => ({
          id: doc.id,
          title: doc.title,
          format: doc.format,
          size: doc.size,
          hash: doc.hash,
          updatedAt: doc.updatedAt,
          metadata: doc,
        })),
      }),
    });
    if (!response.ok) return { ok: false, error: `Sync returned ${response.status}` };
    const data = (await response.json()) as { pushed?: number };
    return { ok: true, pushed: data.pushed ?? 0 };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function pullDocuments(sinceMs = 0): Promise<SyncResult> {
  try {
    const response = await request(`/sync/documents?since=${encodeURIComponent(String(sinceMs))}`);
    if (!response.ok) return { ok: false, error: `Sync returned ${response.status}` };
    const data = (await response.json()) as { documents?: StoredDocument[] };
    return { ok: true, pulled: data.documents?.length ?? 0, documents: data.documents ?? [] };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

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
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function pushNotes(notes: StudyNote[]): Promise<SyncResult> {
  try {
    const response = await request("/sync/notes", { method: "POST", body: JSON.stringify({ notes }) });
    if (!response.ok) return { ok: false, error: `Sync returned ${response.status}` };
    const data = (await response.json()) as { pushed?: number };
    return { ok: true, pushed: data.pushed ?? 0 };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export const neonSchemaSql = "See db/migrations/0001_init.sql and db/migrations/0002_rag_admin.sql";
