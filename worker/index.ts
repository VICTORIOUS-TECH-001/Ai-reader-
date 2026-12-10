/// <reference types="@cloudflare/workers-types" />
import { neon } from "@neondatabase/serverless";

interface Env {
  DATABASE_URL?: string;
  SYNC_TOKEN?: string;
  ALLOWED_ORIGIN?: string;
  AI_PROVIDER?: "local" | "glm" | "openai-compatible" | "ollama";
  GLM_API_KEY?: string;
  GLM_BASE_URL?: string;
  GLM_MODEL?: string;
  OPENAI_COMPATIBLE_API_KEY?: string;
  OPENAI_COMPATIBLE_BASE_URL?: string;
  OPENAI_COMPATIBLE_MODEL?: string;
  OLLAMA_BASE_URL?: string;
  OLLAMA_MODEL?: string;
  TTS_ENDPOINT?: string;
  TTS_API_KEY?: string;
}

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

const SESSION_COOKIE = "fc_reader_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const buckets = new Map<string, number[]>();

function rateLimited(request: Request): boolean {
  const key = request.headers.get("CF-Connecting-IP") ?? "anonymous";
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((time) => now - time < 60_000);
  hits.push(now);
  buckets.set(key, hits);
  return hits.length > 60;
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const configured = (env.ALLOWED_ORIGIN ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const origin = request.headers.get("Origin");
  const fallback = configured[0] ?? new URL(request.url).origin;
  const allowOrigin = origin && configured.includes(origin) ? origin : fallback;
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Owner-Id",
    Vary: "Origin",
  };
}

function json(
  data: unknown,
  status: number,
  request: Request,
  env: Env,
  extra: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      ...corsHeaders(request, env),
      ...extra,
    },
  });
}

async function readJson<T>(request: Request): Promise<T> {
  const text = await request.text();
  if (text.length > 500_000) throw new Error("Payload too large");
  return JSON.parse(text) as T;
}

function database(env: Env): ReturnType<typeof neon> | null {
  return env.DATABASE_URL ? neon(env.DATABASE_URL) : null;
}

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function hmacKey(env: Env): Promise<CryptoKey | null> {
  if (!env.SYNC_TOKEN) return null;
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.SYNC_TOKEN),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function signSession(owner: string, env: Env): Promise<string> {
  const key = await hmacKey(env);
  if (!key) throw new Error("SYNC_TOKEN is not configured");
  const payload = `${base64url(new TextEncoder().encode(owner))}.${Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS}`;
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return `${payload}.${base64url(new Uint8Array(signature))}`;
}

async function verifySession(value: string | undefined, env: Env): Promise<string | null> {
  if (!value) return null;
  const key = await hmacKey(env);
  if (!key) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [encodedOwner, expiry, signature] = parts;
  const payload = `${encodedOwner}.${expiry}`;
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    fromBase64url(signature) as BufferSource,
    new TextEncoder().encode(payload),
  );
  if (!valid) return null;
  if (Number(expiry) * 1000 < Date.now()) return null;
  try {
    return new TextDecoder().decode(fromBase64url(encodedOwner));
  } catch {
    return null;
  }
}

function cookieValue(request: Request, name: string): string | undefined {
  const cookies = request.headers.get("Cookie") ?? "";
  for (const part of cookies.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return undefined;
}

async function ownerId(request: Request, env: Env): Promise<string | null> {
  const sessionOwner = await verifySession(cookieValue(request, SESSION_COOKIE), env);
  if (sessionOwner) return sessionOwner;
  // Server-to-server / CLI access: the bearer token is a server secret and is
  // never shipped to the browser. Only a token holder may choose ownerId.
  const auth = request.headers.get("Authorization");
  if (env.SYNC_TOKEN && auth === `Bearer ${env.SYNC_TOKEN}`) {
    return request.headers.get("X-Owner-Id")?.trim() || "default";
  }
  return null;
}

function aiConfigured(env: Env): boolean {
  switch (env.AI_PROVIDER) {
    case "glm":
      return Boolean(env.GLM_API_KEY);
    case "openai-compatible":
      return Boolean(env.OPENAI_COMPATIBLE_API_KEY);
    case "ollama":
      return Boolean(env.OLLAMA_BASE_URL);
    default:
      return false;
  }
}

async function fetchWithTimeout(input: string, init: RequestInit, timeoutMs = 30_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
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
  if (env.AI_PROVIDER === "glm" || env.AI_PROVIDER === "openai-compatible") {
    return callOpenAICompatible(env, messages);
  }
  throw new Error("No server AI provider configured");
}

async function handleAIChat(request: Request, env: Env): Promise<Response> {
  if (!(await ownerId(request, env))) {
    return json({ error: "Connect a sync session before using server AI" }, 401, request, env);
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
  const answer = await callAI(env, upstreamMessages);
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
  const upstream = await fetchWithTimeout(env.TTS_ENDPOINT, {
    method: "POST",
    headers,
    body: JSON.stringify({
      text: body.text,
      voice: body.voice,
      speed: body.speed ?? 1,
      format: body.format ?? "wav",
    }),
  }, 60_000);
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
  if (!body.token || body.token !== env.SYNC_TOKEN) {
    return json({ error: "Invalid sync token" }, 401, request, env);
  }
  const owner = body.ownerId?.trim() || "default";
  const value = await signSession(owner, env);
  const secure = new URL(request.url).protocol === "https:" ? " Secure;" : "";
  return json({ ok: true, owner }, 200, request, env, {
    "Set-Cookie": `${SESSION_COOKIE}=${value}; HttpOnly;${secure} SameSite=Lax; Path=/api; Max-Age=${SESSION_TTL_SECONDS}`,
  });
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
  let pushed = 0;
  for (const doc of body.documents) {
    if (!doc?.id || !doc?.title || !doc?.format) continue;
    const updatedAtMs = Number(doc.updatedAt ?? Date.now());
    const metadata = doc.metadata ?? (doc as unknown as Record<string, unknown>);
    await sql.query(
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
        Number(doc.size ?? 0),
        updatedAtMs,
        JSON.stringify(metadata),
      ],
    );
    pushed += 1;
  }
  return json({ pushed }, 200, request, env);
}

async function handlePullDocuments(request: Request, env: Env, url: URL): Promise<Response> {
  const owner = await ownerId(request, env);
  if (!owner) return json({ error: "Unauthorized" }, 401, request, env);
  const sql = database(env);
  if (!sql) return json({ error: "Database not configured" }, 503, request, env);
  const since = Number(url.searchParams.get("since") ?? "0") || 0;
  const rows = (await sql.query(
    `SELECT metadata, updated_at_ms FROM documents
     WHERE owner_id = $1 AND updated_at_ms > $2
     ORDER BY updated_at_ms DESC LIMIT 500`,
    [owner, since],
  )) as Array<Record<string, unknown>>;
  return json({ documents: rows.map((row) => row.metadata), since }, 200, request, env);
}

async function handlePushProgress(request: Request, env: Env): Promise<Response> {
  const owner = await ownerId(request, env);
  if (!owner) return json({ error: "Unauthorized" }, 401, request, env);
  const sql = database(env);
  if (!sql) return json({ error: "Database not configured" }, 503, request, env);
  const body = await readJson<ProgressPayload>(request);
  if (!body.documentId) return json({ error: "Missing documentId" }, 400, request, env);
  await sql.query(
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
      body.documentId,
      body.page ?? null,
      body.chapter ?? null,
      body.cfiOrOffset ?? null,
      Math.max(0, Math.min(100, Number(body.percentage) || 0)),
      JSON.stringify(body.location ?? {}),
    ],
  );
  return json({ ok: true }, 200, request, env);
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
  let pushed = 0;
  for (const note of body.notes) {
    if (!note?.id || !note?.title) continue;
    await sql.query(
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
        note.title,
        note.content ?? "",
        note.sourceQuote ?? null,
        note.page ?? null,
        note.type ?? "manual",
        JSON.stringify(note.tags ?? []),
      ],
    );
    pushed += 1;
  }
  return json({ pushed }, 200, request, env);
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
            aiProvider: env.AI_PROVIDER ?? "local",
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
      if (request.method === "POST" && url.pathname === "/api/sync/notes") {
        return await handlePushNotes(request, env);
      }
      return json({ error: "Not found" }, 404, request, env);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return json({ error: message }, 500, request, env);
    }
  },
};
