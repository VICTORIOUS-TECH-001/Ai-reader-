# Neon RAG and Admin Studio

This document describes the server-side RAG system and the separate administration studio added after the original `metadata_only` implementation. The user later changed the requirement: **the AI uses Neon**, external provider keys are entered by an admin, and the admin controls site data from a different HTML page.

## 1. What was built

- **External-provider RAG** in the Cloudflare Worker:
  - OpenAI-compatible chat + embeddings (covers OpenAI, OpenRouter, Groq, Together, GLM base URLs, etc.).
  - Native Anthropic Messages chat.
  - Native Gemini `generateContent` chat and `batchEmbedContents` embeddings.
  - Admin chooses the default chat provider and embedding provider.
- **Neon + pgvector storage** for chunk text, embeddings, citations, encrypted provider keys, admin settings, audit log and query metadata.
- **Per-owner private namespaces plus an admin-published shared corpus**:
  - A reader can retrieve their own private chunks and shared chunks.
  - `owner_id` and `visibility` are enforced in SQL; document IDs are filtered against the same scope.
- **Separate `admin.html`** built as its own Vite entry:
  - `ADMIN_TOKEN` login → HttpOnly, HMAC-signed cookie scoped to `/api/admin`.
  - Inner system prompt, model settings, provider API keys, shared corpus publishing, site-data browsing/deletion/purge, and audit log.
- **Reader integration**:
  - Default AI mode is now `rag`.
  - Grounded AI shows index status, requires an explicit **Index for AI** action, and sends queries to `/api/rag/query`.
  - Summary, notes, flashcards and quiz actions use `/api/rag/generate`.
  - Local extractive tools remain available only when the user explicitly switches to the offline mode.

## 2. Architecture

```
Browser reader (/)
├─ IndexedDB: original files, full chat history, annotations, audio, study data
├─ "Index for AI" → POST /api/rag/index with extracted chunks
└─ Grounded AI → POST /api/rag/query | /api/rag/generate

Cloudflare Worker
├─ /api/session → signed owner cookie (SYNC_TOKEN)
├─ /api/rag/* → embed query → pgvector search → grounded prompt → external chat provider
├─ /api/admin/* → ADMIN_TOKEN session → Neon config/data controls
└─ WebCrypto AES-GCM → encrypt/decrypt provider keys stored in Neon

Neon Postgres
├─ 0001_init.sql → owner-scoped metadata tables
└─ 0002_rag_admin.sql → vector extension, rag_documents, rag_chunks,
                         admin_settings, admin_provider_configs,
                         admin_audit_log, rag_query_log

Admin Studio (/admin.html)
└─ separate Vite HTML entry; no reader service worker; no secrets in the bundle
```

Provider API keys are **never** placed in `VITE_*` variables, `wrangler.toml [vars]`, or returned by any admin endpoint. They are encrypted with AES-GCM before insertion into Neon. The browser only ever receives a masked hint such as `sk-…abcd`.

## 3. Setup

1. Set Worker secrets (production) or `.dev.vars` (local):

   ```bash
   wrangler secret put DATABASE_URL
   wrangler secret put SYNC_TOKEN
   wrangler secret put ADMIN_TOKEN
   wrangler secret put RAG_CONFIG_KEY
   wrangler secret put ALLOWED_ORIGIN
   ```

   `RAG_CONFIG_KEY` is strongly recommended. If omitted, `ADMIN_TOKEN` is used as the AES key material; rotating `ADMIN_TOKEN` then makes stored provider keys unreadable.

2. Apply both Neon migrations:

   ```bash
   cp .env.example .env.local   # add DATABASE_URL
   npm run db:init
   ```

   `0002_rag_admin.sql` runs `CREATE EXTENSION IF NOT EXISTS vector`. Neon provides pgvector; if your plan/database does not, the Admin Studio will report `vectorEnabled: false` and RAG queries will fail until it is enabled.

3. Deploy the Worker + static assets through Workers Builds, or run locally:

   ```bash
   npm run worker:dev
   npm run dev
   ```

4. Open **`/admin.html`**, enter `ADMIN_TOKEN`, then:
   - **Provider keys**: paste at least one chat provider key and one embedding provider key.
   - **Prompt & models**: edit the inner system prompt and defaults.
   - **Shared corpus**: optionally publish text available to all authenticated readers.

5. In the reader:
   - Settings → Optional metadata sync → **Connect sync session** with `SYNC_TOKEN`.
   - Open a document → Grounded AI → **Index for AI**.
   - Ask questions. Answers include `[sN]` citations mapped to the retrieved Neon chunks.

## 4. Admin Studio tabs

| Tab | Purpose |
| --- | --- |
| Overview | Table counts, pgvector status, config-key source, configured providers, data-boundary notice. |
| Prompt & models | Inner system prompt, chat/embedding provider, default models, temperature, top-K, max context chars. |
| Provider keys | Encrypted API key, base URL, chat model and embedding model for each of the three providers; save/remove key. |
| Shared corpus | Paste title + text; Worker chunks, embeds and stores it as `visibility = "shared"`. |
| Site data | Recent documents, notes, progress, conversations, RAG documents and query metadata; delete a row or purge an owner. |
| Audit log | Admin actions with masked key hints; no plaintext keys are logged. |

## 5. API endpoints

All admin requests require `X-Admin-Request: 1` plus either the admin cookie or `Authorization: Bearer ADMIN_TOKEN`. All RAG requests require the normal owner session cookie or a server-to-server `SYNC_TOKEN` bearer token.

| Method | Route | Auth | Purpose |
| --- | --- | --- | --- |
| POST/DELETE | `/api/admin/session` | `ADMIN_TOKEN` in body / cookie | Admin login / logout. |
| GET | `/api/admin/overview` | Admin | Counts, pgvector status, settings, configured providers. |
| GET/PUT | `/api/admin/settings` | Admin | Read / update inner prompt and generation settings. |
| GET | `/api/admin/providers` | Admin | Public provider config (masked key hints only). |
| PUT/DELETE | `/api/admin/providers/:name` | Admin | Store encrypted key / remove key. |
| POST | `/api/admin/corpus` | Admin | Publish shared corpus text. |
| GET | `/api/admin/data` | Admin | Recent rows from owner-scoped tables. |
| POST | `/api/admin/data/delete` | Admin | Delete one whitelisted row. |
| POST | `/api/admin/data/purge` | Admin | Delete all Neon rows for one owner. |
| GET | `/api/admin/audit` | Admin | Recent audit entries. |
| GET | `/api/rag/status` | Owner | Index status, configured providers, shared chunk count. |
| POST | `/api/rag/index` | Owner | Chunk, embed and upsert private document passages. |
| POST | `/api/rag/query` | Owner | Retrieve sources and answer a question. |
| POST | `/api/rag/generate` | Owner | Retrieve sources and run summary/notes/JSON generation. |

The legacy `/api/ai/chat` endpoint returns a clear 400 in `AI_PROVIDER=rag` mode directing clients to `/api/rag/query`.

## 6. Data written to Neon

| Data | Table |
| --- | --- |
| Owner-scoped metadata, progress, notes, conversations, preferences | `0001_init.sql` tables |
| RAG document title, source id, visibility, chunk count, metadata | `rag_documents` |
| Chunk text, citation JSON, embedding model/dimensions, `vector` | `rag_chunks` |
| Encrypted provider API key, IV, masked hint, base URL, models | `admin_provider_configs` |
| Inner system prompt and generation settings | `admin_settings` |
| Admin actions (no plaintext keys) | `admin_audit_log` |
| Query metadata: owner, provider, model, source count, timestamp | `rag_query_log` |

**Not written to Neon:** original PDF/EPUB/DOCX/TXT/MD bytes, full chat history, annotations, bookmarks, vocabulary, flashcards, quizzes, generated audio, or provider plaintext keys. Query text is not stored in `rag_query_log`.

## 7. Security model

- Separate `ADMIN_TOKEN` and HMAC cookie; the cookie path is `/api/admin`, so it is not sent to reader RAG endpoints.
- Custom `X-Admin-Request` header plus CORS allowlist and `SameSite=Lax` mitigate cross-site admin writes.
- Provider keys use AES-GCM with a key derived from `RAG_CONFIG_KEY` (or `ADMIN_TOKEN` fallback) and a random 12-byte IV per key.
- Admin endpoints never return ciphertext, IV, or plaintext keys; only masked hints.
- SQL uses parameterized queries and whitelisted table/key names for admin deletes; no client SQL is executed.
- RAG retrieval always includes `(visibility = 'shared' OR (visibility = 'private' AND owner_id = $owner))`.
- Rate limiting remains in-memory per Worker isolate; use Cloudflare WAF/rate limiting for production-scale abuse protection.

## 8. Known boundaries

- `rag_chunks.embedding` is a bare `vector` column so different provider dimensions can coexist. This means **exact cosine search**, not an HNSW/IVFFlat ANN index. Add a fixed-dimension column and index if the corpus grows large.
- Anthropic has no embeddings API; indexing must use an OpenAI-compatible or Gemini embedding provider.
- No live paid-provider call, Neon production write, or successful Cloudflare deployment was performed in this workspace. Provider adapters are unit-tested with mocked `fetch`; the SQL and Worker routes are type-checked and dry-run built.
- Admin purge is destructive and has no undo; export or snapshot Neon first.
- Shared corpus text is visible to every authenticated reader. Do not publish private material there.
- Changing embedding model/dimension requires re-indexing documents; queries filter by `embedding_dimensions` to avoid pgvector dimension errors.

See also [SETUP_DEPLOYMENT.md](SETUP_DEPLOYMENT.md), [API_COMPATIBILITY.md](API_COMPATIBILITY.md), [DATA_FLOW.md](DATA_FLOW.md), and [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).
