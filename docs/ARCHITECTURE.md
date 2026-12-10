# Architecture report

## 1. Baseline and no-duplication decision

The active branch began with a 54-file Vite/React/TypeScript baseline imported from `origin/arena/f6f093bf-ai-reader@160e5d7`. The separate `VICTORIOUS-TECH-001/aipdfreader` repository is a Next.js 16 + Tailwind v4 application. It was inspected as the likely source of the live "AI PDF Reader Pro" features:

- Web Speech API read aloud
- RSVP speed reading
- GLM summary via a server-side `/api/summarize` proxy using `ZAI_API_KEY`
- Smart Notes and Listen Vault saved locally
- Neon Postgres `users`, `sessions`, `notes`, `vault_items`
- scrypt password hashing and opaque session cookies

That Next.js implementation was **not** copied into this Vite repository. This codebase preserves the user-visible capabilities with original TypeScript modules and a provider-neutral architecture. The prior baseline was upgraded in place rather than replaced by a second application.

## 2. Runtime topology

```
Browser reader (Vite SPA, index.html)
├─ React shell + 11 views
├─ Dexie / IndexedDB: source ArrayBuffers, metadata, annotations, chat, jobs, PCM
├─ PDF.js worker: render + TextLayer
├─ Web SpeechSynthesis: immediate offline narration
└─ optional same-origin /api/* → Cloudflare Worker
   ├─ /api/health, /api/session
   ├─ /api/ai/chat → legacy GLM | OpenAI-compatible | Ollama (server env)
   ├─ /api/tts/synthesize → user-operated Kokoro-ready endpoint
   ├─ /api/sync/* → Neon owner-scoped metadata
   └─ /api/rag/* → embedding provider → Neon pgvector → external chat provider

Admin Studio (separate Vite HTML, admin.html)
└─ /api/admin/* → ADMIN_TOKEN session → Neon config, corpus, site data, audit

Neon Postgres
├─ 0001_init.sql → owner-scoped metadata
└─ 0002_rag_admin.sql → vector, rag_documents, rag_chunks,
                         admin_settings, admin_provider_configs,
                         admin_audit_log, rag_query_log
```

The browser never receives `DATABASE_URL`, `SYNC_TOKEN`, `ADMIN_TOKEN`, `RAG_CONFIG_KEY`, provider plaintext API keys, or a TTS service key. Runtime sync token entry creates a signed, HttpOnly, SameSite=Lax cookie scoped to `/api`; the admin token creates a separate cookie scoped to `/api/admin`. Provider keys are entered in Admin Studio, encrypted with WebCrypto AES-GCM, and stored as ciphertext in Neon.

## 3. Module boundaries

| Boundary | Files | Responsibility |
| --- | --- | --- |
| Shell/navigation | `src/App.tsx`, `src/store/appStore.ts` | View routing, responsive nav, mini-player, toasts, preferences, selection/AI/speed/dictionary seeds. |
| Reader | `src/views/ReaderView.tsx`, `src/lib/pdf/pdfEngine.ts`, `src/lib/docSession.ts` | PDF rendering + text layer; non-PDF article rendering; selection actions; progress; shared in-memory document session. |
| Import | `src/lib/importDoc.ts` | Format detection, SHA-256 dedupe, EPUB/DOCX ZIP safety, sanitization, extracted chunks, IndexedDB binary storage. |
| Data | `src/types.ts`, `src/lib/db/schema.ts`, `src/lib/db/localStore.ts` | Typed entities, Dexie v1→v3 upgrade with `ownerId`, soft delete, scoped queries, backup primitives. |
| Text/audio | `src/lib/text/*`, `src/lib/tts/*`, `src/lib/audio/*` | Tokenization, clause-aware chunks, narration jobs, WAV encoding/concatenation, ZIP export. |
| AI/study | `src/lib/ai/*`, `src/lib/srs/fsrs.ts`, `src/views/AIView.tsx`, `StudyView.tsx` | Grounded answers, offline extractive tools, flashcards/quizzes/notes, ts-fsrs reviews. |
| RAG | `src/lib/rag/*`, `worker/rag.ts`, `db/migrations/0002_rag_admin.sql` | Shared provider adapters, AES-GCM key storage, chunking, prompt building, pgvector retrieval, admin/query API. |
| Admin Studio | `admin.html`, `src/admin/*` | Separate HTML entry, `ADMIN_TOKEN` session, provider keys, system prompt, shared corpus, site-data controls, audit log. |
| Research/dictionary | `src/lib/dict.ts`, `src/views/ResearchView.tsx`, `DictionaryView.tsx` | Timeout/cached dictionary, vocabulary SRS, Crossref/OpenAlex, source cards. |
| Server | `worker/index.ts`, `worker/http.ts`, `worker/db.ts`, `worker/types.ts`, `db/migrations/*.sql`, `scripts/db-init.mjs` | Authenticated API, rate limit, CORS, Neon metadata/RAG schema and migration runner. |

## 4. Local-first core, Neon-backed AI

The initial choice was `metadata_only` for Neon and `adapters_local_first` for AI/TTS. The user later changed the AI requirement: **AI providers are external and the AI uses Neon**. The architecture now keeps the reading core local-first while making server RAG the default AI path:

- Original PDF/chat/notes/audio binaries and full chat history stay in IndexedDB.
- Reading, search, annotations, speed reading, FSRS, notes, quizzes, offline extractive AI and browser narration work with no network.
- RAG chunk text, embeddings, citations, encrypted provider keys, admin settings and audit/query metadata are stored in Neon, but only after an explicit **Index for AI** action or an admin change.
- Private RAG chunks are owner-scoped; an admin-published shared corpus is visible to all authenticated readers.
- External provider keys are entered in the separate Admin Studio, never in the browser bundle or `VITE_*` env.
- Large Kokoro models are never auto-downloaded.
- In `rag` mode, provider/Neon errors are surfaced rather than silently replaced by local answers. Offline extractive tools remain available only when explicitly selected in Settings.
- Browser SpeechSynthesis cannot be captured as PCM. Export includes a manifest and exact text, never a silent WAV placeholder.

## 5. Security architecture

- CSP meta tag and `public/_headers`; `object-src 'none'`, no remote scripts, no `unsafe-eval` except `wasm-unsafe-eval` for future WebGPU model runtimes.
- Untrusted EPUB/DOCX ZIP entries: safe path checks, entry count, uncompressed budget, XML parser error checks, DOMPurify before HTML text extraction, no external entity resolver.
- PDF.js `isEvalSupported: false`, own worker asset, canvas/text layer render cancellation by generation + `AbortController`.
- Worker: per-IP rate limit, CORS allowlist, parameterized Neon queries, signed session cookie, owner-scoped primary keys, no raw client SQL.
- Separate `ADMIN_TOKEN` HMAC cookie scoped to `/api/admin`; admin writes require `X-Admin-Request: 1` plus the cookie or bearer token.
- Provider API keys use WebCrypto AES-GCM with `RAG_CONFIG_KEY` (or `ADMIN_TOKEN` fallback); only ciphertext, IV and a masked hint are stored in Neon. Admin endpoints never return plaintext keys.
- RAG SQL always enforces `(visibility = 'shared' OR (visibility = 'private' AND owner_id = $owner))`; admin deletes use a whitelist of table/key columns.
- `admin.html` is a separate Vite entry with its own CSP, `Cache-Control: no-store`, and service-worker exclusion.
- Soft delete with undo for library; explicit confirmation for permanent delete and clear-all-data.
- Backup import keeps existing IDs and reports duplicates; no production data overwrite.

## 6. Compatibility report

See [API_COMPATIBILITY.md](API_COMPATIBILITY.md) for endpoint/schema mapping from `aipdfreader`, [RAG_ADMIN_STUDIO.md](RAG_ADMIN_STUDIO.md) for the RAG/admin runbook, and [MIGRATION_PLAN.md](MIGRATION_PLAN.md) for Dexie/Neon/backup migration steps. The old Next.js app's account/session tables are intentionally not reused: this app uses local owner IDs plus an optional signed Worker session, with no password database in the browser app.

## 7. Extension points

- OCR: add a local worker behind `src/lib/importDoc.ts` warnings; no UI button is shown until a real engine exists.
- In-browser Kokoro: add a provider in `src/lib/tts/` implementing `synthesize()` with explicit consent and licence notice; current `ServerTTSProvider` is endpoint-neutral.
- Mind maps/research graph: use `SourceReference` and `DocumentChunk` entities; no fake screens shipped.
- M4B chapters: `AudioManifest` and `AudioChapter` already model order/duration; encoder not bundled.
