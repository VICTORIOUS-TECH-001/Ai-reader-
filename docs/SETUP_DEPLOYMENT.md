# Setup and deployment

## 1. Local app (no server required)

Requirements: Node 22.12+ (verified on Node 22.22.3; see `.nvmrc`), npm 10+. Node 22.12.0 is the minimum for Wrangler 4.

```bash
npm ci
cp .env.example .env.local       # optional; only non-secret VITE_* values are used
npm run dev
```

Vite binds `0.0.0.0:5173` and proxies `/api` to `127.0.0.1:8787` for local Worker development. Without the Worker, local-first reading, library, annotations, RSVP, notes, quizzes, FSRS, research document passages, dictionary cache, browser narration, backups and offline extractive AI work. Neon RAG, server AI/TTS, metadata sync and the Admin Studio require the Worker and Neon; see [RAG_ADMIN_STUDIO.md](RAG_ADMIN_STUDIO.md).

## 2. Optional Cloudflare Worker

```bash
cp worker/.dev.vars.example worker/.dev.vars
# Fill DATABASE_URL for Neon, SYNC_TOKEN for reader sessions, ADMIN_TOKEN for
# /admin.html, and RAG_CONFIG_KEY for encrypting provider keys in Neon.
npm run worker:dev
```

`wrangler.toml` uses `worker/index.ts`, `nodejs_compat`, non-secret vars, and serves the Vite build from `dist/` through `[assets]`. `/api/*` is routed to the Worker first; other paths are served as static assets with SPA fallback. For production use `wrangler secret put NAME` for every secret:

```bash
wrangler secret put DATABASE_URL
wrangler secret put SYNC_TOKEN
wrangler secret put ADMIN_TOKEN
wrangler secret put RAG_CONFIG_KEY
wrangler secret put ALLOWED_ORIGIN
wrangler secret put TTS_API_KEY
```

`RAG_CONFIG_KEY` is strongly recommended. If omitted, `ADMIN_TOKEN` is used as AES-GCM key material; rotating `ADMIN_TOKEN` then makes stored provider keys unreadable. External RAG provider API keys are **not** Worker secrets: enter them in `/admin.html`, where they are encrypted and stored in Neon. Legacy `GLM_API_KEY` / `OPENAI_COMPATIBLE_API_KEY` env secrets remain supported only for the deprecated `/api/ai/chat` path.

Set `AI_PROVIDER` to `rag` (default), `local`, `glm`, `openai-compatible`, or `ollama` in Worker vars. Set `ALLOWED_ORIGIN` to the exact production/dev origin. Do not put any secret in `VITE_*`.

## 3. Neon metadata schema

```bash
cp .env.example .env.local
# Set DATABASE_URL in .env.local to your Neon connection string.
npm run db:init
```

`scripts/db-init.mjs` applies every `db/migrations/*.sql` file in order:

- `0001_init.sql` — owner-scoped metadata tables.
- `0002_rag_admin.sql` — `vector` extension, `rag_documents`, `rag_chunks`, `admin_settings`, `admin_provider_configs`, `admin_audit_log`, `rag_query_log`.

Neon stores owner-scoped metadata (metadata fields only — synced document records never contain `fullText`, `pageText` or `chunks`), RAG chunk text, embeddings, citations, encrypted provider keys, admin settings, and audit/query metadata. It does **not** store original PDF/EPUB/DOCX/TXT/MD bytes, full chat history, annotations, bookmarks, vocabulary, flashcards, quizzes or generated audio. Migrations are idempotent (`CREATE EXTENSION IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`) and tracked in `schema_migrations`, so re-running `npm run db:init` only applies files that have not been applied yet. If `vector` is unavailable, enable pgvector on the Neon database before using RAG.

## 4. Runtime sync connection

1. Open Settings → Optional metadata sync → Check API.
2. Click **Connect sync session**.
3. Enter an owner ID and the server `SYNC_TOKEN` at runtime.
4. The Worker returns an HttpOnly, SameSite=Lax, HMAC-signed cookie scoped to `/api`.
5. Use Push metadata / Pull metadata deliberately. Push sends document **metadata only** (never extracted text), splits requests by size, and uploads every document's reading progress, not just the open one. Pull follows server pagination for any library size, adds unknown documents as placeholders, imports notes the local device does not have yet, and applies the newer of local/remote reading progress (local wins on a tie).
6. For Neon RAG, open Grounded AI and click **Index for AI** on a document. Indexing is explicit; no document text is uploaded silently.

The token is not stored in browser storage or the bundle. Neon RAG, server AI and self-hosted TTS also require this session, preventing an open paid-provider proxy. Pulled documents without local binaries are added as `status: "missing"` placeholders; re-import the source file to read them. The separate `/admin.html` uses `ADMIN_TOKEN` and an HttpOnly cookie scoped to `/api/admin`.

## 5. Production build

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run preview
```

Output: `dist/`, including both `index.html` (reader) and `admin.html` (Admin Studio) plus their hashed bundles. Deploy `dist/` to Cloudflare Pages (or any static host that serves SPA fallback to `/index.html`). `public/_headers` is copied into `dist/_headers` by Vite and sets `Cache-Control: no-store` for `/admin.html`.

Recommended Cloudflare Pages configuration:

- Build command: `npm run build`
- Build output: `dist`
- Node version: `22`
- Environment variables: only non-secret `VITE_API_BASE_URL=/api`, `VITE_AI_MODE=rag`, `VITE_TTS_MODE`, `VITE_DICTIONARY_API`, `VITE_OLLAMA_BASE_URL`/`VITE_OLLAMA_MODEL` if needed.

### Cloudflare Workers Builds (single Worker + assets)

The repository also supports deploying the frontend and API as one Worker with static assets. This is the model used by Workers Builds:

- Build command: `npm ci && npm run build`
- Production deploy command: `npx wrangler deploy` (or `npm run worker:deploy`)
- Non-production preview command: `npx wrangler preview` (or `npm run worker:preview`)
- Node version: `22` or `24` (`.nvmrc` pins `22`)

`wrangler.toml` already sets `assets.directory = "./dist"`, `not_found_handling = "single-page-application"`, and `run_worker_first = ["/api/*", "/api"]`. `public/_headers` is copied to `dist/_headers` and is supported by Workers static assets. If the build fails with `The name in 'wrangler.toml' ... must match the name of your Worker`, follow [CLOUDFLARE_BUILDS.md](CLOUDFLARE_BUILDS.md); that message often means a stale `WRANGLER_CI_MATCH_TAG` or an old Wrangler, not just a name typo.

## 6. Routing `/api` to the Worker

If you deploy through Workers Builds with `[assets]` (section 5), the frontend, Admin Studio (`/admin.html`) and `/api/*` are already on the same Worker/origin; no extra route is needed. Keep `VITE_API_BASE_URL=/api` and set `ALLOWED_ORIGIN` to the production origin.

If you deploy the frontend to Cloudflare Pages separately, route the Worker on the **same site** as Pages:

```bash
npm run worker:deploy
```

Then add a Cloudflare route such as `example.com/api/*` to the deployed Worker and keep `VITE_API_BASE_URL=/api`. Set `ALLOWED_ORIGIN` to `https://example.com`. A separate `workers.dev` origin can work for CLI bearer-token calls, but `SameSite=Lax` cookies are not a reliable cross-site browser auth mechanism.

## 7. Security headers and PWA

- `index.html` includes a CSP meta tag; `public/_headers` sets the response CSP and `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`. Vite copies it to `dist/_headers`, where both Cloudflare Pages and Workers static assets apply it.
- `frame-ancestors` and `X-Frame-Options` are intentionally omitted to avoid breaking preview/embedding environments; add them only after reviewing your hosting/iframe policy.
- COOP/COEP are not forced. Browser SpeechSynthesis and the current server TTS adapter do not need cross-origin isolation. If adding an in-browser WebGPU model worker, revisit headers and model download consent.
- `manifest.webmanifest` and `sw.js` cache the reader shell/brand assets. API calls are never cached by the service worker; `/admin.html` is explicitly excluded from the offline shell cache. Increment `CACHE` in `sw.js` when releasing new shell assets.
- `admin.html` has its own CSP meta tag and is marked `Cache-Control: no-store` in `public/_headers`. It does not register the reader service worker.

## 8. Backup/restore

Settings → Local data & backup → choose whether to include original files/cached audio, then Export backup. The ZIP contains `backup.json` and optional `sources/` and `audio/` folders. Import keeps existing IDs, reports duplicates, and restores binary sources as `ArrayBuffer` records. Always export before clearing data or migrating browsers.

## 9. Troubleshooting

| Symptom | Action |
| --- | --- |
| AI answers are extractive | Switch Settings → AI provider to **Neon RAG · external providers**, connect a sync session, index the document, and add provider keys in `/admin.html`. Local extractive mode is intentional when selected. |
| Grounded AI says providers are not configured | Open `/admin.html` → Provider keys, save at least one chat provider key and one OpenAI-compatible/Gemini embedding key, then reload the reader. |
| “Connect a sync session” when indexing | Settings → Optional metadata sync → Connect sync session with `SYNC_TOKEN`; RAG indexing and queries require the owner session. |
| Admin Studio rejects the token | Confirm `ADMIN_TOKEN` is set as a Worker secret and that `ALLOWED_ORIGIN` matches the studio origin. The admin cookie is scoped to `/api/admin`. |
| RAG migration errors | Run `npm run db:init`; `0002_rag_admin.sql` needs the Neon `vector` extension. The Admin Studio Overview reports `vectorEnabled`. |
| Server TTS export has no WAV | Browser SpeechSynthesis cannot be captured. Configure `TTS_ENDPOINT` and select self-hosted TTS, then prepare the job. |
| Worker health unavailable | Start `npm run worker:dev`, or deploy/route the Worker; browser-local features remain usable. |
| Dictionary lookup fails | Save the word manually; cached definitions and FSRS reviews still work offline. |
| Pulled document shows missing source | Re-import the original file; only metadata is synced. |
| PDF has no selectable text | It is likely scanned; OCR is not bundled. |
| Workers Build fails with a Wrangler name/tag mismatch | See [CLOUDFLARE_BUILDS.md](CLOUDFLARE_BUILDS.md): reconcile the dashboard Worker name, reconnect Git after a Worker rename/recreate, and use Wrangler 4 with the correct deploy/preview commands. |

## 10. Admin Studio and Neon RAG

The full RAG/admin runbook is [RAG_ADMIN_STUDIO.md](RAG_ADMIN_STUDIO.md). Quick checklist:

1. Set `DATABASE_URL`, `SYNC_TOKEN`, `ADMIN_TOKEN`, `RAG_CONFIG_KEY` and `ALLOWED_ORIGIN` as Worker secrets.
2. Run `npm run db:init` so both `0001_init.sql` and `0002_rag_admin.sql` are applied.
3. Deploy the Worker + `dist/` assets. Open `/admin.html` and unlock with `ADMIN_TOKEN`.
4. Add external provider keys and edit the inner system prompt.
5. In the reader, connect a sync session, open a document, click **Index for AI**, then ask grounded questions.
6. Use Admin Studio → Site data / Audit log to review or delete Neon rows. Purge is destructive and has no undo.

Private chunks are owner-scoped; shared corpus chunks are visible to all authenticated readers. Provider keys are encrypted in Neon and never returned to the browser.
