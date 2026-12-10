/// <reference types="@cloudflare/workers-types" />
import type { Env } from "./types";
import { database, type SqlClient } from "./db";
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  HttpError,
  corsHeaders,
  fetchWithTimeout,
  json,
  ownerId,
  rateLimited,
  readJson,
  signSession,
  timingSafeEqualString,
} from "./http";
import { handleRagRoutes } from "./rag";

interface AIMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface ChatRequestBody {
  messages?: AIMessage[];
  documentOnly?: boolean;
  context?: string;
  task?: string;
}

interface SyncedDocument {
  id: string;
  title: string;
  format: string;
  size?: number;
  hash?: string;
  updatedAt?: number;
  metadata?: Record<string, unknown>;
}

interface ProgressPayload {
  documentId: string;
  page?: number;
  chapter?: string;
  cfiOrOffset?: string;
  percentage: number;
  location?: Record<string, unknown>;
}

interface SyncedNote {
  id: string;
  documentId?: string;
  title: string;
  content: string;
  sourceQuote?: string;
  page?: number;
  type?: string;
  tags?: string[];
}

interface TtsPayload {
  text: string;
  voice: string;
  speed?: number;
  format?: "wav" | "mp3";
}


function aiConfigured(env: Env): boolean {
  switch (env.AI_PROVIDER) {
    case "glm":
      return Boolean(env.GLM_API_KEY);
    case "openai-compatible":
      return Boolean(env.OPENAI_COMPATIBLE_API_KEY);
    case "ollama":
      return Boolean(env.OLLAMA_BASE_URL);
    case "rag":
      return Boolean(env.DATABASE_URL && env.ADMIN_TOKEN);
    default:
      return false;
  }
}

async function callOpenAICompatible(env: Env, messages: AIMessage[]): Promise<string> {
  const isGlm = env.AI_PROVIDER === "glm";
  const base = (isGlm
    ? env.GLM_BASE_URL || "https://api.z.ai/api/paas/v4"
    : env.OPENAI_COMPATIBLE_BASE_URL || "https://api.openai.com/v1"
  ).replace(/\/$/, "");
  const key = isGlm ? env.GLM_API_KEY : env.OPENAI_COMPATIBLE_API_KEY;
  const model = isGlm
    ? env.GLM_MODEL || "glm-4.5-flash"
    : env.OPENAI_COMPATIBLE_MODEL || "gpt-4o-mini";
  if (!key) throw new Error("AI provider key is not configured");

  const response = await fetchWithTimeout(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({ model, messages, stream: false, temperature: 0.2 }),
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`AI provider returned ${response.status}: ${detail}`);
  }
  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string }; text?: string }>;
  };
  return data.choices?.[0]?.message?.content ?? data.choices?.[0]?.text ?? "";
}

async function callOllama(env: Env, messages: AIMessage[]): Promise<string> {
  const base = (env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
  const response = await fetchWithTimeout(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: env.OLLAMA_MODEL || "llama3",
      messages,
      stream: false,
    }),
  });
  if (!response.ok) throw new Error(`Ollama returned ${response.status}`);
  const data = (await response.json()) as { message?: { content?: string } };
  return data.message?.content ?? "";
}

async function callAI(env: Env, messages: AIMessage[]): Promise<string> {
  if (env.AI_PROVIDER === "ollama") return callOllama(env, messages);
  if (env.AI_PROVIDER === "rag") {
    throw new Error("Legacy /api/ai/chat is disabled in RAG mode; use /api/rag/query");
  }
  if (env.AI_PROVIDER === "glm" || env.AI_PROVIDER === "openai-compatible") {
    return callOpenAICompatible(env, messages);
  }
  throw new Error("No server AI provider configured");
}

async function handleAIChat(request: Request, env: Env): Promise<Response> {
  if (!(await ownerId(request, env))) {
    return json({ error: "Connect a sync session before using server AI" }, 401, request, env);
  }
  if (env.AI_PROVIDER === "rag") {
    return json(
      { error: "Legacy /api/ai/chat is disabled in RAG mode", ragEndpoint: "/api/rag/query" },
      400,
      request,
      env,
    );
  }
  if (!aiConfigured(env)) {
    return json({ error: "No server AI provider configured", localFallback: true }, 501, request, env);
  }
  const body = await readJson<ChatRequestBody>(request);
  const messages = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
  if (messages.length === 0) return json({ error: "Missing messages" }, 400, request, env);
  const last = messages[messages.length - 1];
  const documentOnly = body.documentOnly !== false;
  const system: AIMessage = {
    role: "system",
    content: `You are a precise study assistant for Fire Counsel AI Reader.
${documentOnly ? "Use ONLY the supplied document excerpts." : "Clearly separate document-grounded claims from general knowledge."}
- Never invent page numbers, cases, statutes, quotations, or bibliographic details.
- Cite each document-grounded claim with [sN] where N is the excerpt number.
- If the answer is not in the excerpts, say so explicitly.
- Keep the answer clear and structured.${body.task ? `\nTask: ${body.task}` : ""}`,
  };
  const context = body.context?.slice(0, 24_000) ?? "";
  const userContent = context
    ? `DOCUMENT EXCERPTS:\n${context}\n\nQUESTION: ${last.content}`
    : last.content;
  const upstreamMessages: AIMessage[] = [
    system,
    ...messages.slice(0, -1).filter((message) => message.role !== "system"),
    { role: "user", content: userContent },
  ];
  let answer: string;
  try {
    answer = await callAI(env, upstreamMessages);
  } catch (error) {
    // Upstream provider failures are safe to surface; anything else is not.
    throw new HttpError(
      error instanceof Error ? error.message : String(error),
      502,
      "UPSTREAM_AI_ERROR",
    );
  }
  return json({ answer, provider: env.AI_PROVIDER, documentOnly }, 200, request, env);
}

async function handleTTS(request: Request, env: Env): Promise<Response> {
  if (!(await ownerId(request, env))) {
    return json({ error: "Connect a sync session before using self-hosted TTS" }, 401, request, env);
  }
  if (!env.TTS_ENDPOINT) {
    return json({ error: "No self-hosted TTS endpoint configured", localFallback: true }, 501, request, env);
  }
  const body = await readJson<TtsPayload>(request);
  if (!body.text || body.text.length > 5_000) {
    return json({ error: "Invalid text" }, 400, request, env);
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (env.TTS_API_KEY) headers.Authorization = `Bearer ${env.TTS_API_KEY}`;
  let upstream: Response;
  try {
    upstream = await fetchWithTimeout(env.TTS_ENDPOINT, {
      method: "POST",
      headers,
      body: JSON.stringify({
        text: body.text,
        voice: body.voice,
        speed: body.speed ?? 1,
        format: body.format ?? "wav",
      }),
    }, 60_000);
  } catch {
    throw new HttpError("TTS endpoint is unreachable", 502, "UPSTREAM_TTS_ERROR");
  }
  if (!upstream.ok) {
    const detail = (await upstream.text()).slice(0, 300);
    return json({ error: `TTS provider returned ${upstream.status}: ${detail}` }, 502, request, env);
  }
  return new Response(upstream.body ?? new Uint8Array(), {
    status: 200,
    headers: {
      "Content-Type": upstream.headers.get("Content-Type") || "audio/wav",
      "Cache-Control": "no-store",
      ...corsHeaders(request, env),
    },
  });
}

async function handleSession(request: Request, env: Env): Promise<Response> {
  if (request.method === "DELETE") {
    return json({ ok: true }, 200, request, env, {
      "Set-Cookie": `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api; Max-Age=0`,
    });
  }
  if (!env.SYNC_TOKEN) return json({ error: "Sync is not configured" }, 503, request, env);
  const body = await readJson<{ token?: string; ownerId?: string }>(request);
  if (!body.token || !(await timingSafeEqualString(body.token, env.SYNC_TOKEN))) {
    return json({ error: "Invalid sync token" }, 401, request, env);
  }
  const owner = body.ownerId?.trim() || "default";
  const value = await signSession(owner, env);
  const secure = new URL(request.url).protocol === "https:" ? " Secure;" : "";
  return json({ ok: true, owner }, 200, request, env, {
    "Set-Cookie": `${SESSION_COOKIE}=${value}; HttpOnly;${secure} SameSite=Lax; Path=/api; Max-Age=${SESSION_TTL_SECONDS}`,
  });
}

/** Fields that must never be stored in Neon: extracted text and derived payloads. */
const HEAVY_METADATA_KEYS = ["fullText", "pageText", "chunks", "chapters", "toc", "cover", "error"] as const;

function stripHeavyMetadata(metadata: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = { ...metadata };
  for (const key of HEAVY_METADATA_KEYS) delete clean[key];
  return clean;
}

function finiteNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

type SqlQuery = ReturnType<SqlClient["query"]>;

/** Run query promises in bounded batches so each batch is one HTTP round-trip. */
async function runBatched(sql: SqlClient, queries: SqlQuery[]): Promise<void> {
  const BATCH = 100;
  for (let index = 0; index < queries.length; index += BATCH) {
    await sql.transaction(queries.slice(index, index + BATCH));
  }
}

async function handlePushDocuments(request: Request, env: Env): Promise<Response> {
  const owner = await ownerId(request, env);
  if (!owner) return json({ error: "Unauthorized" }, 401, request, env);
  const sql = database(env);
  if (!sql) return json({ error: "Database not configured" }, 503, request, env);
  const body = await readJson<{ documents?: SyncedDocument[] }>(request);
  if (!Array.isArray(body.documents) || body.documents.length > 500) {
    return json({ error: "Expected at most 500 documents" }, 400, request, env);
  }
  const queries = body.documents
    .filter((doc): doc is SyncedDocument => Boolean(doc?.id && doc?.title && doc?.format))
    .map((doc) =>
      sql.query(
        `INSERT INTO documents
          (owner_id, id, checksum, title, format, size_bytes, updated_at_ms, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
         ON CONFLICT (owner_id, id) DO UPDATE SET
           checksum = EXCLUDED.checksum,
           title = EXCLUDED.title,
           format = EXCLUDED.format,
           size_bytes = EXCLUDED.size_bytes,
           updated_at_ms = EXCLUDED.updated_at_ms,
           metadata = EXCLUDED.metadata,
           updated_at = now()`,
        [
          owner,
          doc.id,
          doc.hash ?? null,
          doc.title,
          doc.format,
          Math.max(0, Math.trunc(finiteNumber(doc.size, 0))),
          Math.max(0, Math.trunc(finiteNumber(doc.updatedAt, Date.now()))),
          JSON.stringify(stripHeavyMetadata(doc.metadata ?? (doc as unknown as Record<string, unknown>))),
        ],
      ),
    );
  await runBatched(sql, queries);
  return json({ pushed: queries.length }, 200, request, env);
}

async function handlePullDocuments(request: Request, env: Env, url: URL): Promise<Response> {
  const owner = await ownerId(request, env);
  if (!owner) return json({ error: "Unauthorized" }, 401, request, env);
  const sql = database(env);
  if (!sql) return json({ error: "Database not configured" }, 503, request, env);
  // Keyset pagination: since=0 means "first page"; otherwise return rows at or
  // older than the previous page's minimum timestamp (ties re-sent, deduped by
  // the client). nextSince is the minimum timestamp of this page.
  const since = Number(url.searchParams.get("since") ?? "0") || 0;
  const rows = (await sql.query(
    `SELECT metadata, updated_at_ms FROM documents
     WHERE owner_id = $1 AND ($2 = 0 OR updated_at_ms <= $2)
     ORDER BY updated_at_ms DESC, id DESC LIMIT 500`,
    [owner, since],
  )) as Array<Record<string, unknown>>;
  const nextSince = rows.reduce(
    (min, row) => (min === 0 ? finiteNumber(row.updated_at_ms, 0) : Math.min(min, finiteNumber(row.updated_at_ms, min))),
    0,
  );
  const documents = rows.map((row) => {
    const metadata = row.metadata && typeof row.metadata === "object"
      ? stripHeavyMetadata(row.metadata as Record<string, unknown>)
      : {};
    return metadata;
  });
  return json({ documents, nextSince, hasMore: rows.length >= 500 }, 200, request, env);
}

async function handlePushProgress(request: Request, env: Env): Promise<Response> {
  const owner = await ownerId(request, env);
  if (!owner) return json({ error: "Unauthorized" }, 401, request, env);
  const sql = database(env);
  if (!sql) return json({ error: "Database not configured" }, 503, request, env);
  const body = await readJson<ProgressPayload | { items?: ProgressPayload[] }>(request);
  const items: ProgressPayload[] =
    "items" in body && Array.isArray(body.items)
      ? body.items
      : [(body as ProgressPayload)];
  if (!items.length) return json({ error: "Missing progress items" }, 400, request, env);
  if (items.length > 500) return json({ error: "Expected at most 500 progress items" }, 400, request, env);
  const queries = items
    .filter((item) => Boolean(item?.documentId))
    .map((item) =>
      sql.query(
        `INSERT INTO reading_progress
          (owner_id, document_id, page, chapter, cfi_or_offset, percentage, location)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
         ON CONFLICT (owner_id, document_id) DO UPDATE SET
           page = EXCLUDED.page,
           chapter = EXCLUDED.chapter,
           cfi_or_offset = EXCLUDED.cfi_or_offset,
           percentage = EXCLUDED.percentage,
           location = EXCLUDED.location,
           updated_at = now()`,
        [
          owner,
          item.documentId,
          Number.isFinite(Number(item.page)) && item.page != null ? Math.trunc(Number(item.page)) : null,
          typeof item.chapter === "string" ? item.chapter.slice(0, 300) : null,
          typeof item.cfiOrOffset === "string" ? item.cfiOrOffset.slice(0, 500) : null,
          Math.max(0, Math.min(100, finiteNumber(item.percentage, 0))),
          JSON.stringify(item.location ?? {}),
        ],
      ),
    );
  if (!queries.length) return json({ error: "Missing documentId" }, 400, request, env);
  await runBatched(sql, queries);
  return json({ ok: true, pushed: queries.length }, 200, request, env);
}

async function handlePullProgress(request: Request, env: Env, url: URL): Promise<Response> {
  const owner = await ownerId(request, env);
  if (!owner) return json({ error: "Unauthorized" }, 401, request, env);
  const sql = database(env);
  if (!sql) return json({ error: "Database not configured" }, 503, request, env);
  const since = Number(url.searchParams.get("since") ?? "0") || 0;
  const rows = (await sql.query(
    `SELECT document_id, page, chapter, cfi_or_offset, percentage, location, updated_at
     FROM reading_progress
     WHERE owner_id = $1 AND ($2 = 0 OR updated_at <= to_timestamp($2 / 1000.0))
     ORDER BY updated_at DESC, document_id DESC LIMIT 500`,
    [owner, since],
  )) as Array<Record<string, unknown>>;
  const updatedMs = (value: unknown): number => {
    const date = value instanceof Date ? value : new Date(String(value ?? 0));
    const time = date.getTime();
    return Number.isFinite(time) ? time : 0;
  };
  const nextSince = rows.reduce(
    (min, row) => (min === 0 ? updatedMs(row.updated_at) : Math.min(min, updatedMs(row.updated_at))),
    0,
  );
  const items = rows.map((row) => ({
    documentId: String(row.document_id ?? ""),
    page: row.page == null ? undefined : Number(row.page),
    chapter: row.chapter == null ? undefined : String(row.chapter),
    cfiOrOffset: row.cfi_or_offset == null ? undefined : String(row.cfi_or_offset),
    percentage: finiteNumber(row.percentage, 0),
    location: (row.location && typeof row.location === "object" ? row.location : {}) as Record<string, unknown>,
    updatedAt: updatedMs(row.updated_at),
  }));
  return json({ items, nextSince, hasMore: rows.length >= 500 }, 200, request, env);
}

async function handlePushNotes(request: Request, env: Env): Promise<Response> {
  const owner = await ownerId(request, env);
  if (!owner) return json({ error: "Unauthorized" }, 401, request, env);
  const sql = database(env);
  if (!sql) return json({ error: "Database not configured" }, 503, request, env);
  const body = await readJson<{ notes?: SyncedNote[] }>(request);
  if (!Array.isArray(body.notes) || body.notes.length > 500) {
    return json({ error: "Expected at most 500 notes" }, 400, request, env);
  }
  const queries = body.notes
    .filter((note): note is SyncedNote => Boolean(note?.id && note?.title))
    .map((note) =>
      sql.query(
        `INSERT INTO study_notes
          (owner_id, id, document_id, title, content, source_quote, page, type, tags)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
         ON CONFLICT (owner_id, id) DO UPDATE SET
           title = EXCLUDED.title,
           content = EXCLUDED.content,
           source_quote = EXCLUDED.source_quote,
           page = EXCLUDED.page,
           type = EXCLUDED.type,
           tags = EXCLUDED.tags,
           updated_at = now()`,
        [
          owner,
          note.id,
          note.documentId ?? null,
          note.title.slice(0, 500),
          (note.content ?? "").slice(0, 100_000),
          note.sourceQuote ?? null,
          Number.isFinite(Number(note.page)) && note.page != null ? Math.trunc(Number(note.page)) : null,
          note.type ?? "manual",
          JSON.stringify(note.tags ?? []),
        ],
      ),
    );
  await runBatched(sql, queries);
  return json({ pushed: queries.length }, 200, request, env);
}

async function handlePullNotes(request: Request, env: Env, url: URL): Promise<Response> {
  const owner = await ownerId(request, env);
  if (!owner) return json({ error: "Unauthorized" }, 401, request, env);
  const sql = database(env);
  if (!sql) return json({ error: "Database not configured" }, 503, request, env);
  const since = Number(url.searchParams.get("since") ?? "0") || 0;
  const rows = (await sql.query(
    `SELECT id, document_id, title, content, source_quote, page, type, tags, created_at, updated_at
     FROM study_notes
     WHERE owner_id = $1 AND ($2 = 0 OR updated_at <= to_timestamp($2 / 1000.0))
     ORDER BY updated_at DESC, id DESC LIMIT 500`,
    [owner, since],
  )) as Array<Record<string, unknown>>;
  const updatedMs = (value: unknown): number => {
    const date = value instanceof Date ? value : new Date(String(value ?? 0));
    const time = date.getTime();
    return Number.isFinite(time) ? time : 0;
  };
  const nextSince = rows.reduce(
    (min, row) => (min === 0 ? updatedMs(row.updated_at) : Math.min(min, updatedMs(row.updated_at))),
    0,
  );
  const notes = rows.map((row) => ({
    id: String(row.id ?? ""),
    documentId: row.document_id ? String(row.document_id) : undefined,
    title: String(row.title ?? ""),
    content: String(row.content ?? ""),
    sourceQuote: row.source_quote ? String(row.source_quote) : undefined,
    page: row.page == null ? undefined : Number(row.page),
    type: String(row.type ?? "manual"),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    createdAt: updatedMs(row.created_at) || Date.now(),
    updatedAt: updatedMs(row.updated_at),
  }));
  return json({ notes, nextSince, hasMore: rows.length >= 500 }, 200, request, env);
}


export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }
    if (rateLimited(request)) {
      return json({ error: "Rate limit exceeded" }, 429, request, env);
    }
    const url = new URL(request.url);
    try {
      if (request.method === "GET" && url.pathname === "/api/health") {
        return json(
          {
            ok: true,
            database: Boolean(env.DATABASE_URL),
            sync: Boolean(env.SYNC_TOKEN),
            authenticated: Boolean(await ownerId(request, env)),
            ai: aiConfigured(env),
            aiProvider: env.AI_PROVIDER ?? "rag",
            admin: Boolean(env.ADMIN_TOKEN),
            rag: Boolean(env.DATABASE_URL && env.ADMIN_TOKEN),
            ragConfigKey: env.RAG_CONFIG_KEY ? "configured" : "admin-token-fallback",
            adminStudio: "/admin.html",
            tts: Boolean(env.TTS_ENDPOINT),
            time: Date.now(),
          },
          200,
          request,
          env,
        );
      }
      if ((request.method === "POST" || request.method === "DELETE") && url.pathname === "/api/session") {
        return await handleSession(request, env);
      }
      if (url.pathname.startsWith("/api/rag/") || url.pathname.startsWith("/api/admin/")) {
        return await handleRagRoutes(request, env, url);
      }
      if (request.method === "POST" && url.pathname === "/api/ai/chat") {
        return await handleAIChat(request, env);
      }
      if (request.method === "POST" && url.pathname === "/api/tts/synthesize") {
        return await handleTTS(request, env);
      }
      if (request.method === "POST" && url.pathname === "/api/sync/documents") {
        return await handlePushDocuments(request, env);
      }
      if (request.method === "GET" && url.pathname === "/api/sync/documents") {
        return await handlePullDocuments(request, env, url);
      }
      if (request.method === "PUT" && url.pathname === "/api/sync/progress") {
        return await handlePushProgress(request, env);
      }
      if (request.method === "GET" && url.pathname === "/api/sync/progress") {
        return await handlePullProgress(request, env, url);
      }
      if (request.method === "POST" && url.pathname === "/api/sync/notes") {
        return await handlePushNotes(request, env);
      }
      if (request.method === "GET" && url.pathname === "/api/sync/notes") {
        return await handlePullNotes(request, env, url);
      }
      return json({ error: "Not found" }, 404, request, env);
    } catch (error) {
      if (error instanceof HttpError) {
        return json({ error: error.message, code: error.code }, error.status, request, env);
      }
      if (error instanceof SyntaxError) {
        return json({ error: "Invalid JSON body", code: "INVALID_JSON" }, 400, request, env);
      }
      // Unexpected failures (SQL, network, programming errors) are logged
      // server-side and never echoed to clients.
      console.error("Unhandled Worker error:", error);
      return json({ error: "Internal server error", code: "INTERNAL" }, 500, request, env);
    }
  },
};
