# Fire Counsel AI Reader

A local-first, professional reading environment for PDF, EPUB, TXT, Markdown and DOCX. Read with a real PDF text layer, listen with resumable narration jobs, speed-read with RSVP, annotate, build source-grounded study material, review with FSRS, and optionally connect a server-side AI/TTS Worker.

**Exact product name:** Fire Counsel AI Reader  
**Brand:** supplied Fire Counsel logo, dark AI background, and orange accents (`#FB5A17`, `#FF9E2F`, `#FFD262`).  
**Design principle:** a professional reader first, a learning platform second, and an AI assistant third.

> No API keys, Neon URLs, original file bytes, full chat histories, annotations or audio binaries are shipped in the browser bundle. Original documents and chat history stay in IndexedDB on this device. Neon, if enabled, stores owner-scoped metadata, RAG chunk text/embeddings/citations, encrypted provider keys, and admin settings/audit metadata.

## Quick start

Requires Node 22.12+ (see `.nvmrc`; Wrangler 4 requires at least 22.12.0).

```bash
npm ci
npm run dev
```

Open the Vite preview. The app works offline with no account, Worker, Neon database or AI key. Browser SpeechSynthesis is the default narration provider.

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run preview
```

For optional metadata sync, Neon RAG and server AI/TTS, see [docs/SETUP_DEPLOYMENT.md](docs/SETUP_DEPLOYMENT.md) and [docs/RAG_ADMIN_STUDIO.md](docs/RAG_ADMIN_STUDIO.md). The separate administration entry is [`/admin.html`](admin.html). For Cloudflare Workers Builds errors such as the Wrangler name/tag mismatch, see [docs/CLOUDFLARE_BUILDS.md](docs/CLOUDFLARE_BUILDS.md).

## What works

| Area | Status | Notes |
| --- | --- | --- |
| Library | Working | Import/search/sort, duplicate Replace / Keep both / Skip, soft delete with undo, trash, export text/notes. |
| Readers | Working | PDF.js canvas + selectable `TextLayer`; EPUB spine chapters, DOCX paragraphs, TXT/MD text; search, TOC, bookmarks, highlights, notes, themes, responsive layout. |
| Listen Vault | Working | Browser read-aloud works offline; chunk jobs persist text hashes, retry counts, cached audio, cursor and manifest. WAV export only when a capture-capable server TTS provider produced PCM. |
| Fast Reader | Working | ORP highlighting, WPM control, punctuation pauses, seek, keyboard controls, local session history. |
| Grounded AI | Working | Strict document-only mode, stable `[sN]` citations, deterministic offline extractive tools, and Neon RAG via admin-configured external providers. |
| Neon RAG + Admin Studio | Partial | OpenAI-compatible / Anthropic / Gemini adapters, pgvector retrieval, encrypted provider keys, separate `/admin.html`, system prompt, shared corpus and site-data controls. No live paid-provider call was exercised. |
| Study | Working | Smart Notes, flashcards, quizzes, quiz attempts, vocabulary, and offline ts-fsrs reviews. |
| Research Desk | Working | Local source cards, Crossref/OpenAlex lookup, DOI/BibTeX/URL import, bibliography export. |
| Settings/backup | Working | Preferences, storage estimate, full JSON/ZIP backup/restore, optional metadata sync, feature status, license notes. |
| PWA/security | Working | Manifest, service worker, CSP meta + `public/_headers`, typed Worker API, signed HttpOnly sync cookie. |
| OCR / mind maps / M4B / handwriting | Later | Honestly labelled in [docs/FEATURE_INVENTORY.md](docs/FEATURE_INVENTORY.md); no fake controls. |

Full status table: [docs/FEATURE_INVENTORY.md](docs/FEATURE_INVENTORY.md).  
Known limitations: [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md).

## Architecture in one page

- `src/App.tsx` — responsive desktop/tablet/mobile shell, persistent mini-player, toasts, navigation.
- `src/views/` — eleven functional views; no static placeholder buttons.
- `src/lib/db/` — Dexie v1→v3 migrations, owner scope, binary assets as structured-cloneable `ArrayBuffer`.
- `src/lib/importDoc.ts` — typed import with ZIP path validation, size budgets, DOMPurify sanitization, SHA-256 deduplication.
- `src/lib/pdf/` — typed PDF.js loader/renderer, text layer, search helper.
- `src/lib/ai/` — provider-neutral adapters, local extractive study tools, citation-safe manager.
- `src/lib/rag/` — shared RAG types, AES-GCM key encryption, chunking, prompt building, provider adapters and browser client.
- `src/admin/`, `admin.html` — separate Admin Studio HTML entry built by Vite.
- `src/lib/tts/` — browser SpeechSynthesis and Kokoro-ready server provider, resumable job engine.
- `worker/index.ts`, `worker/rag.ts` — Cloudflare Worker: health, signed sessions, legacy AI/TTS, Neon metadata sync, RAG and admin APIs. `wrangler.toml` also serves `dist/` as static assets and routes `/api/*` to this Worker.
- `db/migrations/0001_init.sql`, `db/migrations/0002_rag_admin.sql` — owner-scoped Neon metadata and pgvector RAG/admin schema.

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DATA_FLOW.md](docs/DATA_FLOW.md), [docs/API_COMPATIBILITY.md](docs/API_COMPATIBILITY.md), [docs/RAG_ADMIN_STUDIO.md](docs/RAG_ADMIN_STUDIO.md), [docs/MIGRATION_PLAN.md](docs/MIGRATION_PLAN.md), [docs/CLOUDFLARE_BUILDS.md](docs/CLOUDFLARE_BUILDS.md), [docs/CHANGED_FILES.md](docs/CHANGED_FILES.md), [docs/REVIEW_IMPLEMENTATION.md](docs/REVIEW_IMPLEMENTATION.md).

## Privacy and data ownership

| Data | Location |
| --- | --- |
| Original PDF/EPUB/DOCX/TXT/MD bytes | IndexedDB `binaryAssets` (as `ArrayBuffer`), never `window.localStorage`. |
| Extracted text, progress, annotations, bookmarks, notes, chat, vocabulary, flashcards, quizzes, audio jobs | IndexedDB. |
| Generated PCM/WAV chunks | IndexedDB; never uploaded. |
| Optional sync / RAG | Owner-scoped metadata, RAG chunk text, embeddings, citations, encrypted provider keys, admin settings, audit and query metadata, through the Worker. |
| Never in browser bundle | `DATABASE_URL`, `SYNC_TOKEN`, `ADMIN_TOKEN`, `RAG_CONFIG_KEY`, `GLM_API_KEY`, `OPENAI_COMPATIBLE_API_KEY`, `TTS_API_KEY`, provider secrets. |
| Admin Studio | Separate `/admin.html`; `ADMIN_TOKEN` is exchanged for an HttpOnly cookie scoped to `/api/admin`. Provider keys are encrypted in Neon and never returned to the browser. |

The runtime sync token is entered once in Settings, exchanged for a signed HttpOnly cookie, and is not saved by the app. The admin token is entered only in the separate Admin Studio and is likewise never stored in browser storage.

## Environment

Copy `.env.example` and `worker/.dev.vars.example`. Only non-secret `VITE_*` values belong in client env. Server values belong in Worker secrets / `.dev.vars`. For Neon RAG set `DATABASE_URL`, `SYNC_TOKEN`, `ADMIN_TOKEN` and `RAG_CONFIG_KEY`, then run `npm run db:init`. Provider API keys are entered in `/admin.html`, not in env files. Never commit real credentials.

## Verification

Actual local results are recorded in [docs/VERIFICATION.md](docs/VERIFICATION.md), including the unit test suite (Worker auth/routes, TTS engine pause/resume, import safety, Dexie storage, RAG adapters), a Wrangler 4 `deploy --dry-run` (also run in CI), a clean `npm ci` with no deprecation warnings, and a clean full dependency audit. RAG provider adapters are unit-tested with mocked `fetch`; no live paid-provider call, Neon production write, production deployment, uptime or performance claim is fabricated. See [docs/RAG_ADMIN_STUDIO.md](docs/RAG_ADMIN_STUDIO.md) and [docs/DEPENDENCY_AUDIT.md](docs/DEPENDENCY_AUDIT.md).

## Third-party and reference projects

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). ReadEra was used only as a product/UX reference; no source, private implementation, logos, brand identity, proprietary assets or exact screens were copied. Awaaz, OpenReader and ts-fsrs were studied for concepts and their MIT notices are preserved; implementations here are original TypeScript. The separate `aipdfreader` Next.js 16 app was inspected for feature/API compatibility and was not duplicated into this Vite codebase.

## License

Application code in this repository is original unless otherwise noted. Third-party packages retain their own licenses.
