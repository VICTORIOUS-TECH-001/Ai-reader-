/// <reference types="@cloudflare/workers-types" />
import { database, type SqlClient } from "./db";
import {
  base64url,
  cookieValue,
  fromBase64url,
  hmacKeyFor,
  HttpError,
  json,
  ownerId,
  readJson,
  timingSafeEqualString,
} from "./http";
import type { Env } from "./types";
import { decryptSecret, encryptSecret, maskSecret } from "../src/lib/rag/crypto";
import { chunkPlainText } from "../src/lib/rag/chunk";
import { buildGeneratePrompt, buildRagSystemPrompt, buildRagUserPrompt } from "../src/lib/rag/prompt";
import {
  chatWithProvider,
  embedWithProvider,
  type ProviderRuntimeConfig,
} from "../src/lib/rag/providers";
import {
  DEFAULT_RAG_SETTINGS,
  PROVIDER_DEFAULTS,
  RAG_PROVIDER_NAMES,
  isRagProviderName,
  normalizeSettings,
} from "../src/lib/rag/settings";
import type {
  RagChunkInput,
  RagGeneratePayload,
  RagIndexPayload,
  RagProviderName,
  RagProviderPublicConfig,
  RagQueryPayload,
  RagScope,
  RagSettings,
  RagSource,
  RagVisibility,
} from "../src/lib/rag/types";

const ADMIN_COOKIE = "fc_admin_session";
const ADMIN_TTL_SECONDS = 60 * 60 * 8;
const encoder = new TextEncoder();

class RagConfigurationError extends Error {
  constructor(message: string, readonly code = "RAG_NOT_CONFIGURED") {
    super(message);
    this.name = "RagConfigurationError";
  }
}

interface ProviderRow {
  provider?: string;
  base_url?: string | null;
  chat_model?: string | null;
  embedding_model?: string | null;
  encrypted_api_key?: string | null;
  encryption_iv?: string | null;
  key_hint?: string | null;
  updated_at?: string | Date | null;
}

interface PreparedChunk {
  text: string;
  page?: number;
  chapter?: string;
  citation: Record<string, unknown>;
}

function parseJson(value: unknown): Record<string, unknown> {
  if (!value) return {};
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (typeof value === "object") return value as Record<string, unknown>;
  return {};
}

function configSecret(env: Env): { secret: string; source: "configured" | "admin-token-fallback" } {
  const secret = env.RAG_CONFIG_KEY || env.ADMIN_TOKEN || "";
  return {
    secret,
    source: env.RAG_CONFIG_KEY ? "configured" : "admin-token-fallback",
  };
}

async function signAdminSession(env: Env): Promise<string> {
  const key = await hmacKeyFor(env.ADMIN_TOKEN);
  if (!key) throw new Error("ADMIN_TOKEN is not configured");
  const payload = `admin.${Math.floor(Date.now() / 1000) + ADMIN_TTL_SECONDS}`;
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return `${payload}.${base64url(new Uint8Array(signature))}`;
}

async function verifyAdminSession(value: string | undefined, env: Env): Promise<boolean> {
  if (!value || !env.ADMIN_TOKEN) return false;
  const key = await hmacKeyFor(env.ADMIN_TOKEN);
  if (!key) return false;
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== "admin") return false;
  const payload = `${parts[0]}.${parts[1]}`;
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    fromBase64url(parts[2]) as BufferSource,
    encoder.encode(payload),
  );
  return valid && Number(parts[1]) * 1000 >= Date.now();
}

async function isAdmin(request: Request, env: Env): Promise<boolean> {
  if (request.headers.get("X-Admin-Request") !== "1") return false;
  const auth = request.headers.get("Authorization");
  if (env.ADMIN_TOKEN && auth?.startsWith("Bearer ")) {
    if (await timingSafeEqualString(auth.slice("Bearer ".length), env.ADMIN_TOKEN)) return true;
  }
  return verifyAdminSession(cookieValue(request, ADMIN_COOKIE), env);
}

/** Builds (does not await) the audit insert so it can join a transaction. */
function audit(sql: SqlClient, actor: string, action: string, details: Record<string, unknown>): ReturnType<SqlClient["query"]> {
  return sql.query(
    `INSERT INTO admin_audit_log (actor, action, details) VALUES ($1, $2, $3::jsonb)`,
    [actor, action, JSON.stringify(details)],
  );
}

async function getSettings(sql: SqlClient): Promise<RagSettings> {
  const rows = (await sql.query(`SELECT value FROM admin_settings WHERE key = 'rag'`, [])) as Array<{ value?: unknown }>;
  return normalizeSettings(rows[0]?.value ?? DEFAULT_RAG_SETTINGS);
}

async function saveSettings(sql: SqlClient, settings: RagSettings, actor: string): Promise<RagSettings> {
  await sql.query(
    `INSERT INTO admin_settings (key, value, updated_by)
     VALUES ('rag', $1::jsonb, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [JSON.stringify(settings), actor],
  );
  await audit(sql, actor, "settings.update", { chatProvider: settings.chatProvider, embeddingProvider: settings.embeddingProvider });
  return settings;
}

async function getProviderRows(sql: SqlClient): Promise<ProviderRow[]> {
  return (await sql.query(
    `SELECT provider, base_url, chat_model, embedding_model, encrypted_api_key, encryption_iv, key_hint, updated_at
     FROM admin_provider_configs`,
    [],
  )) as ProviderRow[];
}

async function getProviderPublic(sql: SqlClient): Promise<RagProviderPublicConfig[]> {
  const rows = await getProviderRows(sql);
  const byProvider = new Map(rows.map((row) => [String(row.provider), row]));
  return RAG_PROVIDER_NAMES.map((provider) => {
    const row = byProvider.get(provider);
    return {
      provider,
      baseUrl: row?.base_url || PROVIDER_DEFAULTS[provider].baseUrl,
      chatModel: row?.chat_model || PROVIDER_DEFAULTS[provider].chatModel,
      embeddingModel: row?.embedding_model || PROVIDER_DEFAULTS[provider].embeddingModel,
      hasKey: Boolean(row?.encrypted_api_key && row?.encryption_iv),
      keyHint: row?.key_hint ?? undefined,
      updatedAt: row?.updated_at ? String(row.updated_at) : undefined,
    };
  });
}

async function getProviderRuntime(
  sql: SqlClient,
  env: Env,
  provider: RagProviderName,
): Promise<ProviderRuntimeConfig | null> {
  const rows = (await sql.query(
    `SELECT provider, base_url, chat_model, embedding_model, encrypted_api_key, encryption_iv
     FROM admin_provider_configs WHERE provider = $1`,
    [provider],
  )) as ProviderRow[];
  const row = rows[0];
  if (!row?.encrypted_api_key || !row?.encryption_iv) return null;
  let apiKey: string;
  try {
    apiKey = await decryptSecret(row.encrypted_api_key, row.encryption_iv, configSecret(env).secret);
  } catch {
    throw new HttpError(
      "Stored provider key could not be decrypted. Check RAG_CONFIG_KEY (rotating ADMIN_TOKEN without it breaks decryption).",
      500,
      "DECRYPT_FAILED",
    );
  }
  return {
    provider,
    apiKey,
    baseUrl: row.base_url ?? undefined,
    chatModel: row.chat_model ?? undefined,
    embeddingModel: row.embedding_model ?? undefined,
  };
}

async function getChatRuntime(sql: SqlClient, env: Env, settings: RagSettings): Promise<ProviderRuntimeConfig> {
  const order: RagProviderName[] = [
    settings.chatProvider,
    ...RAG_PROVIDER_NAMES.filter((provider) => provider !== settings.chatProvider),
  ];
  for (const provider of order) {
    const runtime = await getProviderRuntime(sql, env, provider);
    if (runtime) return runtime;
  }
  throw new RagConfigurationError("No external chat provider key is configured. Add one in Admin Studio.");
}

async function getEmbeddingRuntime(sql: SqlClient, env: Env, settings: RagSettings): Promise<ProviderRuntimeConfig> {
  const preferred = settings.embeddingProvider;
  const order: RagProviderName[] = [
    preferred,
    ...(["openai-compatible", "gemini"] as const).filter((provider) => provider !== preferred),
  ];
  for (const provider of order) {
    const runtime = await getProviderRuntime(sql, env, provider);
    if (runtime && runtime.provider !== "anthropic") return runtime;
  }
  throw new RagConfigurationError("No embedding provider key is configured. Add an OpenAI-compatible or Gemini key in Admin Studio.");
}

async function saveProviderConfig(
  sql: SqlClient,
  env: Env,
  provider: string,
  body: Record<string, unknown>,
  actor: string,
): Promise<RagProviderPublicConfig> {
  if (!isRagProviderName(provider)) throw new HttpError("Unsupported provider", 400, "INVALID_PROVIDER");
  const rows = (await sql.query(
    `SELECT encrypted_api_key, encryption_iv, key_hint FROM admin_provider_configs WHERE provider = $1`,
    [provider],
  )) as ProviderRow[];
  const existing = rows[0];
  let ciphertext = existing?.encrypted_api_key ?? "";
  let iv = existing?.encryption_iv ?? "";
  let keyHint = existing?.key_hint ?? "";
  if (typeof body.apiKey === "string" && body.apiKey.trim()) {
    const apiKey = body.apiKey.trim().slice(0, 500);
    const encrypted = await encryptSecret(apiKey, configSecret(env).secret);
    ciphertext = encrypted.ciphertext;
    iv = encrypted.iv;
    keyHint = maskSecret(apiKey);
  }
  if (!ciphertext || !iv) throw new HttpError("API key is required", 400, "API_KEY_REQUIRED");
  const baseUrl = typeof body.baseUrl === "string"
    ? body.baseUrl.trim().slice(0, 300) || null
    : existing?.base_url ?? null;
  const chatModel = typeof body.chatModel === "string"
    ? body.chatModel.trim().slice(0, 120) || null
    : existing?.chat_model ?? null;
  const embeddingModel = typeof body.embeddingModel === "string"
    ? body.embeddingModel.trim().slice(0, 120) || null
    : existing?.embedding_model ?? null;
  await sql.query(
    `INSERT INTO admin_provider_configs
       (provider, base_url, chat_model, embedding_model, encrypted_api_key, encryption_iv, key_hint, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (provider) DO UPDATE SET
       base_url = EXCLUDED.base_url,
       chat_model = EXCLUDED.chat_model,
       embedding_model = EXCLUDED.embedding_model,
       encrypted_api_key = EXCLUDED.encrypted_api_key,
       encryption_iv = EXCLUDED.encryption_iv,
       key_hint = EXCLUDED.key_hint,
       updated_by = EXCLUDED.updated_by,
       updated_at = now()`,
    [provider, baseUrl, chatModel, embeddingModel, ciphertext, iv, keyHint, actor],
  );
  await audit(sql, actor, "provider.update", { provider, keyHint });
  const next = await getProviderPublic(sql);
  return next.find((item) => item.provider === provider)!;
}

async function deleteProviderConfig(sql: SqlClient, provider: string, actor: string): Promise<void> {
  if (!isRagProviderName(provider)) throw new HttpError("Unsupported provider", 400, "INVALID_PROVIDER");
  await sql.query(`DELETE FROM admin_provider_configs WHERE provider = $1`, [provider]);
  await audit(sql, actor, "provider.delete", { provider });
}

function normalizeScope(value: unknown): RagScope {
  return value === "private" || value === "shared" ? value : "all";
}

function sanitizeDocumentIds(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const ids = value
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((item) => item.trim().slice(0, 200))
    .slice(0, 50);
  return ids.length ? ids : undefined;
}

function sanitizeHistory(value: unknown): Array<{ role: "user" | "assistant"; content: string }> {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is { role: string; content: string } =>
      Boolean(item) && typeof item === "object" &&
      typeof (item as { role?: unknown }).role === "string" &&
      typeof (item as { content?: unknown }).content === "string")
    .map((item) => ({
      role: item.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: item.content.slice(0, 2_000),
    }))
    .slice(-6);
}

function prepareChunks(inputs: unknown, maxChunks = 800): PreparedChunk[] {
  if (!Array.isArray(inputs)) throw new HttpError("Expected a chunks array", 400, "INVALID_CHUNKS");
  const out: PreparedChunk[] = [];
  for (const raw of inputs.slice(0, 400)) {
    if (!raw || typeof raw !== "object") continue;
    const input = raw as RagChunkInput;
    const text = typeof input.text === "string" ? input.text.trim().slice(0, 8_000) : "";
    if (!text) continue;
    const page = typeof input.page === "number" && Number.isFinite(input.page) ? input.page : undefined;
    const chapter = typeof input.chapter === "string" ? input.chapter.slice(0, 200) : undefined;
    const citation: Record<string, unknown> = {
      page,
      chapter,
      location: input.location ?? {},
      sourceReference: input.sourceReference,
    };
    for (const piece of chunkPlainText(text)) {
      out.push({ text: piece.text, page, chapter, citation });
      if (out.length >= maxChunks) return out;
    }
  }
  return out;
}

async function stableRagId(parts: string[]): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(parts.join("\u0000")));
  return `rag_${base64url(new Uint8Array(digest)).slice(0, 32)}`;
}

/**
 * Wrap provider/network failures so their (bounded) messages stay visible to
 * users while unexpected errors never leak internals.
 */
function asProviderError(error: unknown): HttpError {
  if (error instanceof HttpError) return error;
  if (error instanceof RagConfigurationError) {
    return new HttpError(error.message, 503, error.code);
  }
  return new HttpError(error instanceof Error ? error.message : String(error), 502, "PROVIDER_ERROR");
}

async function embedPrepared(
  sql: SqlClient,
  env: Env,
  settings: RagSettings,
  chunks: PreparedChunk[],
): Promise<{ runtime: ProviderRuntimeConfig; embeddings: number[][]; model: string; dimensions: number }> {
  const runtime = await getEmbeddingRuntime(sql, env, settings);
  const texts = chunks.map((chunk) => chunk.text);
  const embeddings: number[][] = [];
  let model = "";
  for (let index = 0; index < texts.length; index += 32) {
    let result: Awaited<ReturnType<typeof embedWithProvider>>;
    try {
      result = await embedWithProvider(runtime, texts.slice(index, index + 32));
    } catch (error) {
      throw asProviderError(error);
    }
    if (!model) model = result.model;
    embeddings.push(...result.embeddings);
  }
  if (embeddings.length !== texts.length) throw new Error("Embedding provider returned a mismatched number of vectors");
  const dimensions = embeddings[0]?.length ?? 0;
  if (!dimensions || embeddings.some((embedding) => embedding.length !== dimensions)) {
    throw new Error("Embedding provider returned inconsistent dimensions");
  }
  return { runtime, embeddings, model, dimensions };
}

async function storeDocument(
  sql: SqlClient,
  options: {
    owner: string;
    visibility: RagVisibility;
    sourceDocumentId: string;
    title: string;
    format?: string;
    hash?: string;
    metadata?: Record<string, unknown>;
    createdBy: string;
    chunks: PreparedChunk[];
    embeddings: number[][];
    model: string;
    dimensions: number;
  },
): Promise<{ documentId: string; chunkCount: number }> {
  const documentId = await stableRagId([options.owner, options.visibility, options.sourceDocumentId]);
  type SqlQuery = ReturnType<SqlClient["query"]>;
  const queries: SqlQuery[] = [];
  queries.push(
    sql.query(
      `INSERT INTO rag_documents
         (id, owner_id, visibility, source_document_id, title, source_format, source_hash, chunk_count, metadata, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         source_format = EXCLUDED.source_format,
         source_hash = EXCLUDED.source_hash,
         chunk_count = EXCLUDED.chunk_count,
         metadata = EXCLUDED.metadata,
         created_by = EXCLUDED.created_by,
         updated_at = now()`,
      [
        documentId,
        options.owner,
        options.visibility,
        options.sourceDocumentId,
        options.title,
        options.format ?? null,
        options.hash ?? null,
        options.chunks.length,
        JSON.stringify(options.metadata ?? {}),
        options.createdBy,
      ],
    ),
  );
  for (let index = 0; index < options.chunks.length; index += 1) {
    const chunk = options.chunks[index];
    const embedding = options.embeddings[index];
    queries.push(
      sql.query(
        `INSERT INTO rag_chunks
           (id, document_id, owner_id, visibility, chunk_index, content, citation, embedding_model, embedding_dimensions, embedding)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10::vector)
         ON CONFLICT (id) DO UPDATE SET
           content = EXCLUDED.content,
           citation = EXCLUDED.citation,
           embedding_model = EXCLUDED.embedding_model,
           embedding_dimensions = EXCLUDED.embedding_dimensions,
           embedding = EXCLUDED.embedding`,
        [
          `${documentId}:${index}`,
          documentId,
          options.owner,
          options.visibility,
          index,
          chunk.text,
          JSON.stringify(chunk.citation),
          options.model,
          options.dimensions,
          JSON.stringify(embedding),
        ],
      ),
    );
  }
  queries.push(sql.query(`DELETE FROM rag_chunks WHERE document_id = $1 AND chunk_index >= $2`, [documentId, options.chunks.length]));
  queries.push(sql.query(`UPDATE rag_documents SET chunk_count = $2, updated_at = now() WHERE id = $1`, [documentId, options.chunks.length]));
  // Bounded batches: each batch is one Neon HTTP round-trip inside a single
  // non-interactive transaction. This keeps indexing far below the Workers
  // subrequest cap and keeps per-request payloads small (embeddings dominate).
  const BATCH = 32;
  for (let start = 0; start < queries.length; start += BATCH) {
    await sql.transaction(queries.slice(start, start + BATCH));
  }
  return { documentId, chunkCount: options.chunks.length };
}

function mapSourceRow(row: Record<string, unknown>): RagSource {
  const citation = parseJson(row.citation);
  const page = typeof citation.page === "number" ? citation.page : undefined;
  const chapter = typeof citation.chapter === "string" ? citation.chapter : undefined;
  return {
    id: String(row.id ?? ""),
    documentId: String(row.document_id ?? ""),
    sourceDocumentId: row.source_document_id ? String(row.source_document_id) : undefined,
    title: String(row.title ?? "Untitled"),
    excerpt: String(row.content ?? ""),
    page,
    chapter,
    score: Number(row.score ?? 0),
    visibility: row.visibility === "shared" ? "shared" : "private",
    citation,
  };
}

async function retrieveSources(
  sql: SqlClient,
  owner: string,
  queryEmbedding: number[],
  dimensions: number,
  scope: RagScope,
  documentIds: string[] | undefined,
  topK: number,
): Promise<RagSource[]> {
  const vectorLiteral = JSON.stringify(queryEmbedding);
  const params: unknown[] = [vectorLiteral, dimensions, owner];
  const conditions = [
    "c.embedding IS NOT NULL",
    "c.embedding_dimensions = $2",
    "(c.visibility = 'shared' OR (c.visibility = 'private' AND c.owner_id = $3))",
  ];
  if (scope === "private") conditions.push("c.visibility = 'private'");
  if (scope === "shared") conditions.push("c.visibility = 'shared'");
  if (documentIds?.length) {
    params.push(documentIds);
    conditions.push(`d.source_document_id = ANY($${params.length}::text[])`);
  }
  params.push(Math.max(1, Math.min(12, Math.round(topK))));
  const limitParam = params.length;
  const rows = (await sql.query(
    `SELECT c.id, c.document_id, d.source_document_id, d.title, c.content, c.citation, c.visibility,
            1 - (c.embedding <=> $1::vector) AS score
     FROM rag_chunks c
     JOIN rag_documents d ON d.id = c.document_id
     WHERE ${conditions.join(" AND ")}
     ORDER BY c.embedding <=> $1::vector
     LIMIT $${limitParam}`,
    params,
  )) as Array<Record<string, unknown>>;
  return rows.map(mapSourceRow);
}

async function logQuery(
  sql: SqlClient,
  owner: string,
  provider: RagProviderName,
  model: string,
  sourceCount: number,
): Promise<void> {
  await sql.query(
    `INSERT INTO rag_query_log (owner_id, provider, model, source_count) VALUES ($1, $2, $3, $4)`,
    [owner, provider, model, sourceCount],
  );
}

async function handleRagStatus(request: Request, env: Env): Promise<Response> {
  const owner = await ownerId(request, env);
  if (!owner) return json({ error: "Connect a sync session before using Neon RAG" }, 401, request, env);
  const sql = database(env);
  if (!sql) return json({ error: "Database not configured" }, 503, request, env);
  const settings = await getSettings(sql);
  const chat = await getChatRuntime(sql, env, settings).catch(() => null);
  const embedding = await getEmbeddingRuntime(sql, env, settings).catch(() => null);
  const docs = (await sql.query(
    `SELECT source_document_id, title, chunk_count, updated_at
     FROM rag_documents WHERE owner_id = $1 AND visibility = 'private'
     ORDER BY updated_at DESC`,
    [owner],
  )) as Array<Record<string, unknown>>;
  const shared = (await sql.query(
    `SELECT COUNT(*)::int AS count FROM rag_chunks WHERE visibility = 'shared'`,
    [],
  )) as Array<{ count?: number }>;
  return json(
    {
      authenticated: true,
      configured: Boolean(chat && embedding),
      chatProvider: chat?.provider ?? settings.chatProvider,
      embeddingProvider: embedding?.provider ?? settings.embeddingProvider,
      documents: docs.map((row) => ({
        sourceDocumentId: String(row.source_document_id ?? ""),
        title: String(row.title ?? "Untitled"),
        chunkCount: Number(row.chunk_count ?? 0),
        updatedAt: String(row.updated_at ?? ""),
      })),
      sharedChunks: Number(shared[0]?.count ?? 0),
      adminStudio: "/admin.html",
    },
    200,
    request,
    env,
  );
}

async function handleRagIndex(request: Request, env: Env): Promise<Response> {
  const owner = await ownerId(request, env);
  if (!owner) return json({ error: "Connect a sync session before indexing" }, 401, request, env);
  const sql = database(env);
  if (!sql) return json({ error: "Database not configured" }, 503, request, env);
  const body = await readJson<RagIndexPayload>(request);
  const documentId = typeof body.documentId === "string" ? body.documentId.trim().slice(0, 200) : "";
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 300) : "";
  if (!documentId || !title) throw new HttpError("Missing documentId or title", 400, "INVALID_DOCUMENT");
  const chunks = prepareChunks(body.chunks);
  if (!chunks.length) throw new HttpError("No indexable text was supplied", 400, "NO_TEXT");
  const settings = await getSettings(sql);
  const embedded = await embedPrepared(sql, env, settings, chunks);
  const stored = await storeDocument(sql, {
    owner,
    visibility: "private",
    sourceDocumentId: documentId,
    title,
    format: typeof body.format === "string" ? body.format.slice(0, 50) : undefined,
    hash: typeof body.hash === "string" ? body.hash.slice(0, 200) : undefined,
    metadata: body.metadata && typeof body.metadata === "object" ? body.metadata : {},
    createdBy: owner,
    chunks,
    embeddings: embedded.embeddings,
    model: embedded.model,
    dimensions: embedded.dimensions,
  });
  return json(
    { documentId: stored.documentId, chunkCount: stored.chunkCount, model: embedded.model },
    200,
    request,
    env,
  );
}

async function handleRagQuery(request: Request, env: Env): Promise<Response> {
  const owner = await ownerId(request, env);
  if (!owner) return json({ error: "Connect a sync session before querying" }, 401, request, env);
  const sql = database(env);
  if (!sql) return json({ error: "Database not configured" }, 503, request, env);
  const body = await readJson<RagQueryPayload>(request);
  const query = typeof body.query === "string" ? body.query.trim().slice(0, 4_000) : "";
  if (!query) throw new HttpError("Missing query", 400, "INVALID_QUERY");
  const settings = await getSettings(sql);
  const chatRuntime = await getChatRuntime(sql, env, settings);
  const embeddingRuntime = await getEmbeddingRuntime(sql, env, settings);
  let embeddingResult: Awaited<ReturnType<typeof embedWithProvider>>;
  try {
    embeddingResult = await embedWithProvider(embeddingRuntime, [query]);
  } catch (error) {
    throw asProviderError(error);
  }
  const queryEmbedding = embeddingResult.embeddings[0];
  const sources = await retrieveSources(
    sql,
    owner,
    queryEmbedding,
    queryEmbedding.length,
    normalizeScope(body.scope),
    sanitizeDocumentIds(body.documentIds),
    settings.topK,
  );
  if (sources.length === 0) {
    return json(
      {
        answer: "I could not find relevant indexed passages. Index this document for AI, or publish a shared corpus in Admin Studio.",
        sources: [],
        provider: chatRuntime.provider,
        model: chatRuntime.chatModel || PROVIDER_DEFAULTS[chatRuntime.provider].chatModel,
        usedSources: 0,
      },
      200,
      request,
      env,
    );
  }
  const { prompt, used } = buildRagUserPrompt(query, sources, settings.maxContextChars);
  const system = buildRagSystemPrompt(settings, body.strict !== false);
  let result: Awaited<ReturnType<typeof chatWithProvider>>;
  try {
    result = await chatWithProvider(
      chatRuntime,
      system,
      [...sanitizeHistory(body.history), { role: "user", content: prompt }],
      { temperature: settings.temperature, maxTokens: 1_024 },
    );
  } catch (error) {
    throw asProviderError(error);
  }
  await logQuery(sql, owner, result.provider, result.model, used.length);
  return json(
    {
      answer: result.text,
      sources: used,
      provider: result.provider,
      model: result.model,
      usedSources: used.length,
    },
    200,
    request,
    env,
  );
}

async function handleRagGenerate(request: Request, env: Env): Promise<Response> {
  const owner = await ownerId(request, env);
  if (!owner) return json({ error: "Connect a sync session before generating" }, 401, request, env);
  const sql = database(env);
  if (!sql) return json({ error: "Database not configured" }, 503, request, env);
  const body = await readJson<RagGeneratePayload>(request);
  const task = typeof body.task === "string" ? body.task.trim().slice(0, 4_000) : "";
  if (!task) throw new HttpError("Missing task", 400, "INVALID_TASK");
  const format = body.format === "json" ? "json" : "text";
  const settings = await getSettings(sql);
  const chatRuntime = await getChatRuntime(sql, env, settings);
  const embeddingRuntime = await getEmbeddingRuntime(sql, env, settings);
  let embeddingResult: Awaited<ReturnType<typeof embedWithProvider>>;
  try {
    embeddingResult = await embedWithProvider(embeddingRuntime, [task]);
  } catch (error) {
    throw asProviderError(error);
  }
  const queryEmbedding = embeddingResult.embeddings[0];
  const sources = await retrieveSources(
    sql,
    owner,
    queryEmbedding,
    queryEmbedding.length,
    normalizeScope(body.scope),
    sanitizeDocumentIds(body.documentIds),
    Math.min(12, settings.topK + 2),
  );
  const { prompt, used } = buildGeneratePrompt(task, sources, settings.maxContextChars, format);
  const system = buildRagSystemPrompt(settings, body.strict !== false);
  let result: Awaited<ReturnType<typeof chatWithProvider>>;
  try {
    result = await chatWithProvider(
      chatRuntime,
      system,
      [{ role: "user", content: prompt }],
      { temperature: format === "json" ? 0 : settings.temperature, maxTokens: 2_048 },
    );
  } catch (error) {
    throw asProviderError(error);
  }
  await logQuery(sql, owner, result.provider, result.model, used.length);
  return json(
    {
      text: result.text,
      sources: used,
      provider: result.provider,
      model: result.model,
      usedSources: used.length,
    },
    200,
    request,
    env,
  );
}

async function handleAdminLogin(request: Request, env: Env): Promise<Response> {
  const body = await readJson<{ token?: string }>(request);
  if (!body.token || !env.ADMIN_TOKEN || !(await timingSafeEqualString(body.token, env.ADMIN_TOKEN))) {
    return json({ error: "Invalid admin token" }, 401, request, env);
  }
  const value = await signAdminSession(env);
  const secure = new URL(request.url).protocol === "https:" ? " Secure;" : "";
  return json({ ok: true }, 200, request, env, {
    "Set-Cookie": `${ADMIN_COOKIE}=${value}; HttpOnly;${secure} SameSite=Lax; Path=/api/admin; Max-Age=${ADMIN_TTL_SECONDS}`,
  });
}

async function handleAdminOverview(request: Request, env: Env, sql: SqlClient): Promise<Response> {
  const counts = (await sql.query(
    `SELECT
       (SELECT count(*)::int FROM documents) AS documents,
       (SELECT count(*)::int FROM reading_progress) AS progress,
       (SELECT count(*)::int FROM study_notes) AS notes,
       (SELECT count(*)::int FROM ai_conversations) AS conversations,
       (SELECT count(*)::int FROM user_preferences) AS preferences,
       (SELECT count(*)::int FROM rag_documents) AS rag_documents,
       (SELECT count(*)::int FROM rag_chunks) AS rag_chunks,
       (SELECT count(*)::int FROM rag_query_log) AS rag_queries,
       (SELECT count(*)::int FROM admin_provider_configs) AS provider_keys,
       (SELECT count(*)::int FROM admin_audit_log) AS audit_entries`,
    [],
  )) as Array<Record<string, number>>;
  const extension = (await sql.query(`SELECT extname FROM pg_extension WHERE extname = 'vector'`, [])) as Array<Record<string, unknown>>;
  const settings = await getSettings(sql);
  const providers = await getProviderPublic(sql);
  return json(
    {
      counts: counts[0] ?? {},
      vectorEnabled: extension.length > 0,
      configKeySource: configSecret(env).source,
      settings,
      providersConfigured: providers.filter((provider) => provider.hasKey).map((provider) => provider.provider),
      adminStudio: "/admin.html",
    },
    200,
    request,
    env,
  );
}

async function handleAdminData(request: Request, env: Env, sql: SqlClient): Promise<Response> {
  const [documents, notes, progress, conversations, ragDocuments, queries] = await Promise.all([
    sql.query(`SELECT owner_id, id, title, format, updated_at FROM documents ORDER BY updated_at DESC LIMIT 25`, []),
    sql.query(`SELECT owner_id, id, document_id, title, updated_at FROM study_notes ORDER BY updated_at DESC LIMIT 25`, []),
    sql.query(`SELECT owner_id, document_id, percentage, updated_at FROM reading_progress ORDER BY updated_at DESC LIMIT 25`, []),
    sql.query(`SELECT owner_id, id, document_id, title, updated_at FROM ai_conversations ORDER BY updated_at DESC LIMIT 25`, []),
    sql.query(`SELECT id, owner_id, visibility, source_document_id, title, chunk_count, created_at FROM rag_documents ORDER BY created_at DESC LIMIT 25`, []),
    sql.query(`SELECT id::text AS id, owner_id, provider, model, source_count, created_at FROM rag_query_log ORDER BY created_at DESC LIMIT 25`, []),
  ]);
  return json(
    {
      documents,
      notes,
      progress,
      conversations,
      ragDocuments,
      queries,
    },
    200,
    request,
    env,
  );
}

const DELETABLE_TABLES: Record<string, { table: string; key: string }> = {
  documents: { table: "documents", key: "id" },
  reading_progress: { table: "reading_progress", key: "document_id" },
  bookmarks: { table: "bookmarks", key: "id" },
  annotations: { table: "annotations", key: "id" },
  vocabulary_entries: { table: "vocabulary_entries", key: "id" },
  audiobooks: { table: "audiobooks", key: "id" },
  audio_chapters: { table: "audio_chapters", key: "id" },
  audio_chunks: { table: "audio_chunks", key: "id" },
  study_notes: { table: "study_notes", key: "id" },
  flashcards: { table: "flashcards", key: "id" },
  quizzes: { table: "quizzes", key: "id" },
  quiz_attempts: { table: "quiz_attempts", key: "id" },
  ai_conversations: { table: "ai_conversations", key: "id" },
  reading_sessions: { table: "reading_sessions", key: "id" },
  rag_documents: { table: "rag_documents", key: "id" },
  rag_query_log: { table: "rag_query_log", key: "id" },
};

const OWNER_TABLES = [
  "documents",
  "reading_progress",
  "bookmarks",
  "annotations",
  "vocabulary_entries",
  "audiobooks",
  "audio_chapters",
  "audio_chunks",
  "study_notes",
  "flashcards",
  "quizzes",
  "quiz_attempts",
  "ai_conversations",
  "reading_sessions",
  "user_preferences",
  "rag_documents",
  "rag_query_log",
];

async function handleAdminDelete(request: Request, env: Env, sql: SqlClient): Promise<Response> {
  const body = await readJson<{ table?: string; ownerId?: string; id?: string }>(request);
  const target = body.table ? DELETABLE_TABLES[body.table] : undefined;
  const ownerId = body.ownerId?.trim();
  const id = body.id?.trim();
  if (!target || !ownerId || !id) throw new HttpError("Invalid table, ownerId or id", 400, "INVALID_DELETE");
  await sql.transaction([
    sql.query(
      `DELETE FROM ${target.table} WHERE owner_id = $1 AND ${target.key}::text = $2`,
      [ownerId, id],
    ),
    audit(sql, "admin", "data.delete", { table: target.table, ownerId, id }),
  ]);
  return json({ ok: true }, 200, request, env);
}

async function handleAdminPurge(request: Request, env: Env, sql: SqlClient): Promise<Response> {
  const body = await readJson<{ ownerId?: string }>(request);
  const owner = body.ownerId?.trim();
  if (!owner) throw new HttpError("Missing ownerId", 400, "INVALID_PURGE");
  const queries: Array<ReturnType<SqlClient["query"]>> = OWNER_TABLES.map((table) =>
    sql.query(`DELETE FROM ${table} WHERE owner_id = $1`, [owner]),
  );
  queries.push(audit(sql, "admin", "data.purge", { ownerId: owner }));
  await sql.transaction(queries);
  return json({ ok: true, ownerId: owner }, 200, request, env);
}

async function handleAdminCorpus(request: Request, env: Env, sql: SqlClient): Promise<Response> {
  const body = await readJson<{ title?: string; text?: string; format?: string; metadata?: Record<string, unknown> }>(request);
  const title = typeof body.title === "string" ? body.title.trim().slice(0, 300) : "";
  const text = typeof body.text === "string" ? body.text.slice(0, 200_000) : "";
  if (!title || !text.trim()) throw new HttpError("Missing title or text", 400, "INVALID_CORPUS");
  const chunks = prepareChunks([{ text }], 300);
  if (!chunks.length) throw new HttpError("No indexable text was supplied", 400, "NO_TEXT");
  const settings = await getSettings(sql);
  const embedded = await embedPrepared(sql, env, settings, chunks);
  const sourceDocumentId = `corpus_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
  const stored = await storeDocument(sql, {
    owner: "admin",
    visibility: "shared",
    sourceDocumentId,
    title,
    format: typeof body.format === "string" ? body.format.slice(0, 50) : "text",
    metadata: body.metadata && typeof body.metadata === "object" ? body.metadata : {},
    createdBy: "admin",
    chunks,
    embeddings: embedded.embeddings,
    model: embedded.model,
    dimensions: embedded.dimensions,
  });
  await audit(sql, "admin", "corpus.publish", { sourceDocumentId, title, chunkCount: stored.chunkCount });
  return json(
    { documentId: stored.documentId, sourceDocumentId, chunkCount: stored.chunkCount, model: embedded.model },
    200,
    request,
    env,
  );
}

async function handleAdmin(request: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname;
  if (request.headers.get("X-Admin-Request") !== "1") {
    return json({ error: "Missing X-Admin-Request header" }, 403, request, env);
  }
  if (!env.ADMIN_TOKEN) {
    return json({ error: "ADMIN_TOKEN is not configured" }, 503, request, env);
  }
  if (path === "/api/admin/session" && request.method === "POST") return handleAdminLogin(request, env);
  if (path === "/api/admin/session" && request.method === "DELETE") {
    return json({ ok: true }, 200, request, env, {
      "Set-Cookie": `${ADMIN_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/admin; Max-Age=0`,
    });
  }
  if (!(await isAdmin(request, env))) {
    return json({ error: "Admin authentication required" }, 401, request, env);
  }
  const sql = database(env);
  if (!sql) return json({ error: "Database not configured" }, 503, request, env);

  if (path === "/api/admin/overview" && request.method === "GET") return handleAdminOverview(request, env, sql);
  if (path === "/api/admin/settings" && request.method === "GET") {
    return json({ settings: await getSettings(sql) }, 200, request, env);
  }
  if (path === "/api/admin/settings" && request.method === "PUT") {
    const body = await readJson<Record<string, unknown>>(request);
    const current = await getSettings(sql);
    const settings = normalizeSettings({ ...current, ...body });
    return json({ settings: await saveSettings(sql, settings, "admin") }, 200, request, env);
  }
  if (path === "/api/admin/providers" && request.method === "GET") {
    return json({ providers: await getProviderPublic(sql) }, 200, request, env);
  }
  const providerMatch = path.match(/^\/api\/admin\/providers\/([a-z-]+)$/);
  if (providerMatch && request.method === "PUT") {
    const body = await readJson<Record<string, unknown>>(request);
    return json({ provider: await saveProviderConfig(sql, env, providerMatch[1], body, "admin") }, 200, request, env);
  }
  if (providerMatch && request.method === "DELETE") {
    await deleteProviderConfig(sql, providerMatch[1], "admin");
    return json({ ok: true }, 200, request, env);
  }
  if (path === "/api/admin/corpus" && request.method === "POST") return handleAdminCorpus(request, env, sql);
  if (path === "/api/admin/data" && request.method === "GET") return handleAdminData(request, env, sql);
  if (path === "/api/admin/data/delete" && request.method === "POST") return handleAdminDelete(request, env, sql);
  if (path === "/api/admin/data/purge" && request.method === "POST") return handleAdminPurge(request, env, sql);
  if (path === "/api/admin/audit" && request.method === "GET") {
    const rows = await sql.query(
      `SELECT id::text AS id, actor, action, details, created_at FROM admin_audit_log ORDER BY created_at DESC LIMIT 50`,
      [],
    );
    return json({ entries: rows }, 200, request, env);
  }
  return json({ error: "Not found" }, 404, request, env);
}

async function handleRag(request: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname;
  if (path === "/api/rag/status" && request.method === "GET") return handleRagStatus(request, env);
  if (path === "/api/rag/index" && request.method === "POST") return handleRagIndex(request, env);
  if (path === "/api/rag/query" && request.method === "POST") return handleRagQuery(request, env);
  if (path === "/api/rag/generate" && request.method === "POST") return handleRagGenerate(request, env);
  return json({ error: "Not found" }, 404, request, env);
}

export async function handleRagRoutes(request: Request, env: Env, url: URL): Promise<Response> {
  try {
    if (url.pathname.startsWith("/api/admin/")) return await handleAdmin(request, env, url);
    return await handleRag(request, env, url);
  } catch (error) {
    if (error instanceof HttpError) {
      return json({ error: error.message, code: error.code }, error.status, request, env);
    }
    if (error instanceof RagConfigurationError) {
      return json({ error: error.message, code: error.code }, 503, request, env);
    }
    if (error instanceof SyntaxError) {
      return json({ error: "Invalid JSON body", code: "INVALID_JSON" }, 400, request, env);
    }
    const message = error instanceof Error ? error.message : String(error);
    console.error("Unhandled RAG/admin error:", error);
    if (/relation .* does not exist|extension .* does not exist|type .* does not exist/i.test(message)) {
      return json(
        {
          error: "Database schema is out of date. Run `npm run db:init` to apply the Neon migrations.",
          code: "RAG_MIGRATION_REQUIRED",
        },
        500,
        request,
        env,
      );
    }
    return json({ error: "Internal server error", code: "INTERNAL" }, 500, request, env);
  }
}
