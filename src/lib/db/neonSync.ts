// Optional Neon (Postgres) sync adapter.
//
// IMPORTANT: The app is local-first — PDFs and chat history stay in the browser
// (IndexedDB). This adapter ONLY mirrors lightweight document *metadata* to Neon
// when explicitly configured. It is disabled unless VITE_NEON_DATABASE_URL is
// set, and it should be fronted by a small server/Worker that holds the secret
// in production (a raw Neon connection string in a client bundle is insecure).
//
// The connection string is read from the build-time env var and never from
// untrusted user input. If you need runtime configuration, proxy it through an
// authenticated endpoint instead of embedding it.

import { neon } from "@neondatabase/serverless";
import type { StoredDocument } from "@/types";

const CONNECTION_STRING = import.meta.env.VITE_NEON_DATABASE_URL ?? "";

export const neonEnabled = Boolean(CONNECTION_STRING);

export interface SyncResult {
  pushed: number;
  pulled: number;
  ok: boolean;
  error?: string;
}

/**
 * Create the metadata table if it does not exist. Idempotent.
 * Call this once from a server context, or run the SQL in `neonSchemaSql`.
 */
export const neonSchemaSql = `
CREATE TABLE IF NOT EXISTS counsel_documents (
  id TEXT PRIMARY KEY,
  hash TEXT NOT NULL,
  title TEXT NOT NULL,
  format TEXT NOT NULL,
  size BIGINT NOT NULL,
  added_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  reading_progress_pct REAL NOT NULL DEFAULT 0,
  favourite BOOLEAN NOT NULL DEFAULT FALSE
);
`;

let sql: ((query: string, ...params: unknown[]) => Promise<unknown[]>) | null = null;

function client() {
  if (!neonEnabled) return null;
  if (!sql) sql = neon(CONNECTION_STRING) as unknown as typeof sql;
  return sql;
}

/** Push local document metadata to Neon. PDF binaries are NOT sent. */
export async function pushDocuments(docs: StoredDocument[]): Promise<SyncResult> {
  const q = client();
  if (!q) return { pushed: 0, pulled: 0, ok: false, error: "neon not configured" };
  try {
    await q(neonSchemaSql);
    for (const d of docs) {
      await q(
        `INSERT INTO counsel_documents
           (id, hash, title, format, size, added_at, updated_at, reading_progress_pct, favourite)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           updated_at = EXCLUDED.updated_at,
           reading_progress_pct = EXCLUDED.reading_progress_pct,
           favourite = EXCLUDED.favourite`,
        [
          d.id,
          d.hash,
          d.title,
          d.format,
          d.size,
          d.addedAt,
          d.updatedAt,
          d.readingProgressPct,
          d.favourite,
        ],
      );
    }
    return { pushed: docs.length, pulled: 0, ok: true };
  } catch (e) {
    return { pushed: 0, pulled: 0, ok: false, error: String(e) };
  }
}

/** Pull any metadata rows newer than the provided timestamp. */
export async function pullDocuments(sinceMs = 0): Promise<SyncResult> {
  const q = client();
  if (!q) return { pushed: 0, pulled: 0, ok: false, error: "neon not configured" };
  try {
    const rows = (await q(
      `SELECT * FROM counsel_documents WHERE updated_at > $1 ORDER BY updated_at DESC LIMIT 200`,
      [sinceMs],
    )) as Array<Record<string, unknown>>;
    return { pushed: 0, pulled: rows.length, ok: true };
  } catch (e) {
    return { pushed: 0, pulled: 0, ok: false, error: String(e) };
  }
}
