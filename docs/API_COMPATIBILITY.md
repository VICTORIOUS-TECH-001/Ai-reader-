# API and database compatibility plan

## 1. Old application observations

The inspected `VICTORIOUS-TECH-001/aipdfreader` source is a Next.js 16 app with:

- `/api/summarize`: server-side GLM proxy using `ZAI_API_KEY`, default `glm-4.5-flash`, `ZAI_BASE_URL`, `ZAI_MODEL`.
- Neon schema: `users`, `sessions`, `notes`, `vault_items`.
- scrypt password hashing, opaque session cookies, cloud sync with local/offline fallback.
- Web Speech read aloud, RSVP, Smart Notes, Listen Vault.

This repository does **not** import that Next.js code or connect to those tables by default.

## 2. New Worker API

All routes are same-origin `/api/*` when deployed behind Cloudflare Pages. Responses are JSON unless noted, include CORS headers from an allowlist, `Cache-Control: no-store`, `X-Content-Type-Options`, and `Referrer-Policy`.

| Method | Route | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/health` | Optional | Reports Worker, database, sync-session, AI and TTS configuration. Does not return secrets. |
| POST | `/api/session` | `SYNC_TOKEN` in body | Exchange runtime token for HMAC-signed HttpOnly cookie (`owner.exp.signature`). |
| DELETE | `/api/session` | None | Clear session cookie. |
| POST | `/api/ai/chat` | Signed session or CLI bearer token | Document-grounded GLM / OpenAI-compatible / Ollama proxy. Returns `answer`, `provider`, `documentOnly`. |
| POST | `/api/tts/synthesize` | Signed session or CLI bearer token | Proxy to operator `TTS_ENDPOINT`; returns audio bytes. |
| POST | `/api/sync/documents` | Owner session | Upsert owner-scoped document metadata (max 500 per request; heavy fields such as `fullText`/`pageText`/`chunks` are stripped server-side). |
| GET | `/api/sync/documents?since=` | Owner session | Pull one keyset page of metadata rows (≤500). `since=0` (or omitted) is the first page; otherwise rows at or older than the previous page's `nextSince`. Response: `{ documents, nextSince, hasMore }`. |
| PUT | `/api/sync/progress` | Owner session | Upsert reading progress — a single row (`documentId` present) or a batch (`{ items: [...] }`, max 500). |
| GET | `/api/sync/progress?since=` | Owner session | Pull one keyset page of progress rows (`{ items, nextSince, hasMore }`). |
| POST | `/api/sync/notes` | Owner session | Upsert study note text (max 500). |
| GET | `/api/sync/notes?since=` | Owner session | Pull one keyset page of notes (`{ notes, nextSince, hasMore }`). |

The client chunks pushes by serialized size (≤~200 KB per request) and follows `nextSince` until `hasMore` is false, so libraries larger than 500 documents sync completely.

CLI example (server-to-server only; token is a server secret):

```bash
curl -H "Authorization: Bearer $SYNC_TOKEN" -H "X-Owner-Id: local-user" \
  https://example.com/api/health
```

## 2a. Neon RAG and Admin Studio API

All `/api/admin/*` requests also require `X-Admin-Request: 1` plus either the HMAC admin cookie or `Authorization: Bearer ADMIN_TOKEN`. All `/api/rag/*` requests require the owner session cookie or a server-to-server `SYNC_TOKEN` bearer token.

| Method | Route | Auth | Purpose |
| --- | --- | --- | --- |
| POST/DELETE | `/api/admin/session` | `ADMIN_TOKEN` in body / cookie | Admin Studio login / logout. |
| GET | `/api/admin/overview` | Admin | Counts, pgvector status, settings, configured providers. |
| GET/PUT | `/api/admin/settings` | Admin | Inner system prompt and generation settings. |
| GET | `/api/admin/providers` | Admin | Public provider config; masked key hints only. |
| PUT/DELETE | `/api/admin/providers/:name` | Admin | Store encrypted API key / remove key. |
| POST | `/api/admin/corpus` | Admin | Chunk, embed and publish a shared corpus. |
| GET | `/api/admin/data` | Admin | Recent rows from owner-scoped tables. |
| POST | `/api/admin/data/delete` | Admin | Delete one whitelisted row. |
| POST | `/api/admin/data/purge` | Admin | Delete all Neon rows for one owner. |
| GET | `/api/admin/audit` | Admin | Recent admin actions. |
| GET | `/api/rag/status` | Owner | Index status, configured providers, shared chunk count. |
| POST | `/api/rag/index` | Owner | Chunk, embed and upsert private passages. |
| POST | `/api/rag/query` | Owner | pgvector retrieval + grounded chat answer. |
| POST | `/api/rag/generate` | Owner | pgvector retrieval + summary/notes/JSON generation. |

`/api/ai/chat` remains for legacy env-configured providers; with `AI_PROVIDER=rag` it returns HTTP 400 and points to `/api/rag/query`. See [RAG_ADMIN_STUDIO.md](RAG_ADMIN_STUDIO.md).

## 3. Compatibility mapping

| Old capability | New equivalent | Compatibility note |
| --- | --- | --- |
| `/api/summarize` GLM summary | `POST /api/rag/generate` with task; admin-configured provider key | New default retrieves Neon chunks server-side; legacy `/api/ai/chat` still accepts client excerpts with `AI_PROVIDER=glm`. |
| `ZAI_API_KEY` / `ZAI_BASE_URL` / `ZAI_MODEL` | `GLM_API_KEY` / `GLM_BASE_URL` / `GLM_MODEL` | Renamed for provider neutrality; set as Worker secrets/vars. |
| Neon `notes` | `study_notes` + local Dexie `notes` | New schema uses `(owner_id, id)`; old rows are not overwritten. |
| Neon `vault_items` | `audiobooks`, `audio_chapters`, `audio_chunks` metadata | Binary audio remains local; no cloud blob storage. |
| Neon `users`/`sessions` | Local `ownerId` + signed Worker session cookie | No password database in this app; no automatic account migration. |
| Web Speech read aloud | `SpeechSynthesisProvider` + `Read Aloud` / Listen Vault | Preserved; now chunked/resumable with manifest. |
| RSVP speed reading | `SpeedView` | Preserved with session history. |
| Smart Notes | `NotesView` / `StudyView` / `AIView` | Preserved with source-grounded generation. |
| Listen Vault | `ListenView` | Preserved with retry/cache/export boundaries. |

## 4. Neon schema compatibility

`db/migrations/0001_init.sql` is additive and idempotent. It does not create or alter `users`, `sessions`, `notes`, or `vault_items`. New tables are owner-scoped and use `JSONB` for typed local metadata. `db/migrations/0002_rag_admin.sql` adds the `vector` extension, `rag_documents`, `rag_chunks`, `admin_settings`, `admin_provider_configs`, `admin_audit_log` and `rag_query_log`; `scripts/db-init.mjs` applies both files in order. If both apps share one Neon database, use a separate schema/database for this app until an explicit data mapping is approved.

## 5. Client compatibility contract

- `src/lib/db/neonSync.ts` expects `/health`, `/session`, `/sync/documents`, `/sync/progress`, `/sync/notes`.
- `src/lib/ai/serverProvider.ts` expects `{ answer, provider, documentOnly }` or `{ error, localFallback }` with HTTP 501 (legacy path).
- `src/lib/rag/client.ts` expects `{ answer, sources, provider, model, usedSources }` from `/api/rag/query`, `{ text, sources, provider, model, usedSources }` from `/api/rag/generate`, and `RagStatus` from `/api/rag/status`.
- `src/admin/AdminStudio.tsx` sends `X-Admin-Request: 1` and expects admin endpoints never to return plaintext keys.
- `src/lib/tts/kokoro.ts` expects raw audio bytes with `Content-Type`; WAV/PCM is preferred.
- All client requests use `credentials: "include"`; no token is read from localStorage.
- Health may report `database: true` while `authenticated: false`; sync/RAG actions return 401 until Connect is used. Health also reports `admin`, `rag`, `ragConfigKey` and `adminStudio`.

## 6. Versioning

The API has no URL version prefix yet. Any breaking response change should add `/api/v2/*` or a negotiated `X-API-Version` header. Neon migrations are numbered; Dexie versions are declared in `src/lib/db/schema.ts`.
