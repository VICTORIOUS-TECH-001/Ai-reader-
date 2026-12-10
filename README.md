# Fire Counsel AI Reader

A local-first, professional reading environment for PDF, EPUB, TXT, Markdown and DOCX. Read with a real PDF text layer, listen with resumable narration jobs, speed-read with RSVP, annotate, build source-grounded study material, review with FSRS, and optionally connect a server-side AI/TTS Worker.

**Exact product name:** Fire Counsel AI Reader  
**Brand:** supplied Fire Counsel logo, dark AI background, and orange accents (`#FB5A17`, `#FF9E2F`, `#FFD262`).  
**Design principle:** a professional reader first, a learning platform second, and an AI assistant third.

> No API keys, Neon URLs, PDFs, chat histories, notes or audio binaries are shipped in the browser bundle. Documents and chat history stay in IndexedDB on this device. Neon, if enabled, stores owner-scoped metadata only.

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

For optional metadata sync and server AI/TTS, see [docs/SETUP_DEPLOYMENT.md](docs/SETUP_DEPLOYMENT.md). For Cloudflare Workers Builds errors such as the Wrangler name/tag mismatch, see [docs/CLOUDFLARE_BUILDS.md](docs/CLOUDFLARE_BUILDS.md).

## What works

| Area | Status | Notes |
| --- | --- | --- |
| Library | Working | Import/search/sort, duplicate Replace / Keep both / Skip, soft delete with undo, trash, export text/notes. |
| Readers | Working | PDF.js canvas + selectable `TextLayer`; EPUB spine chapters, DOCX paragraphs, TXT/MD text; search, TOC, bookmarks, highlights, notes, themes, responsive layout. |
| Listen Vault | Working | Browser read-aloud works offline; chunk jobs persist text hashes, retry counts, cached audio, cursor and manifest. WAV export only when a capture-capable server TTS provider produced PCM. |
| Fast Reader | Working | ORP highlighting, WPM control, punctuation pauses, seek, keyboard controls, local session history. |
| Grounded AI | Working | Strict document-only mode, stable `[sN]` citation mapping, deterministic local extractive fallback; GLM/OpenAI-compatible/Ollama adapters behind server settings. |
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
- `src/lib/tts/` — browser SpeechSynthesis and Kokoro-ready server provider, resumable job engine.
- `worker/index.ts` — Cloudflare Worker: health, signed session, grounded AI proxy, TTS proxy, Neon metadata sync. `wrangler.toml` also serves `dist/` as static assets and routes `/api/*` to this Worker.
- `db/migrations/0001_init.sql` — owner-scoped Neon metadata schema.

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DATA_FLOW.md](docs/DATA_FLOW.md), [docs/API_COMPATIBILITY.md](docs/API_COMPATIBILITY.md), [docs/MIGRATION_PLAN.md](docs/MIGRATION_PLAN.md), [docs/CLOUDFLARE_BUILDS.md](docs/CLOUDFLARE_BUILDS.md), [docs/CHANGED_FILES.md](docs/CHANGED_FILES.md), [docs/REVIEW_IMPLEMENTATION.md](docs/REVIEW_IMPLEMENTATION.md).

## Privacy and data ownership

| Data | Location |
| --- | --- |
| Original PDF/EPUB/DOCX/TXT/MD bytes | IndexedDB `binaryAssets` (as `ArrayBuffer`), never `window.localStorage`. |
| Extracted text, progress, annotations, bookmarks, notes, chat, vocabulary, flashcards, quizzes, audio jobs | IndexedDB. |
| Generated PCM/WAV chunks | IndexedDB; never uploaded. |
| Optional sync | Owner-scoped document metadata, reading progress and note text only, through the Worker. |
| Never in browser bundle | `DATABASE_URL`, `SYNC_TOKEN`, `GLM_API_KEY`, `OPENAI_COMPATIBLE_API_KEY`, `TTS_API_KEY`, provider secrets. |

The runtime sync token is entered once in Settings, exchanged for a signed HttpOnly cookie, and is not saved by the app.

## Environment

Copy `.env.example` and `worker/.dev.vars.example`. Only non-secret `VITE_*` values belong in client env. Server values belong in Worker secrets / `.dev.vars`. Never commit real credentials.

## Verification

Actual local results are recorded in [docs/VERIFICATION.md](docs/VERIFICATION.md), including a Wrangler 4 `deploy --dry-run` that parses the config and reads `dist/` assets. No screenshots, production deployment, uptime or performance claims are fabricated. `npm audit --omit=dev` currently reports zero production vulnerabilities after the DOMPurify upgrade; see [docs/DEPENDENCY_AUDIT.md](docs/DEPENDENCY_AUDIT.md).

## Third-party and reference projects

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). ReadEra was used only as a product/UX reference; no source, private implementation, logos, brand identity, proprietary assets or exact screens were copied. Awaaz, OpenReader and ts-fsrs were studied for concepts and their MIT notices are preserved; implementations here are original TypeScript. The separate `aipdfreader` Next.js 16 app was inspected for feature/API compatibility and was not duplicated into this Vite codebase.

## License

Application code in this repository is original unless otherwise noted. Third-party packages retain their own licenses.
