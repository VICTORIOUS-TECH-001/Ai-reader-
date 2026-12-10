# Setup and deployment

## 1. Local app (no server required)

Requirements: Node 20+ (verified on Node 22.22.3), npm 10+.

```bash
npm ci
cp .env.example .env.local       # optional; only non-secret VITE_* values are used
npm run dev
```

Vite binds `0.0.0.0:5173` and proxies `/api` to `127.0.0.1:8787` for local Worker development. Without the Worker, local-first reading, library, annotations, RSVP, notes, quizzes, FSRS, research document passages, dictionary cache, browser narration and backups work. Server AI/TTS and metadata sync show honest errors or local fallback.

## 2. Optional Cloudflare Worker

```bash
cp worker/.dev.vars.example worker/.dev.vars
# Fill DATABASE_URL only if using Neon; fill SYNC_TOKEN with a long random value.
# Add provider keys only if you intentionally enable that provider.
npm run worker:dev
```

`wrangler.toml` uses `worker/index.ts`, `nodejs_compat`, and non-secret vars only. For production use `wrangler secret put NAME` for every secret:

```bash
wrangler secret put DATABASE_URL
wrangler secret put SYNC_TOKEN
wrangler secret put GLM_API_KEY
wrangler secret put OPENAI_COMPATIBLE_API_KEY
wrangler secret put TTS_API_KEY
```

Set `AI_PROVIDER` to `local`, `glm`, `openai-compatible`, or `ollama` in Worker vars. Set `ALLOWED_ORIGIN` to the exact Pages/dev origin. Set `GLM_BASE_URL`, `GLM_MODEL`, `OPENAI_COMPATIBLE_BASE_URL`, `OPENAI_COMPATIBLE_MODEL`, `OLLAMA_BASE_URL`, `TTS_ENDPOINT` as needed. Do not put these secrets in `VITE_*`.

## 3. Neon metadata schema

```bash
cp .env.example .env.local
# Set DATABASE_URL in .env.local to your Neon connection string.
npm run db:init
```

`scripts/db-init.mjs` applies `db/migrations/0001_init.sql`. All tables use `owner_id`; no PDF bytes, chat history, annotations or audio binaries are written to Neon. The migration is idempotent (`CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`).

## 4. Runtime sync connection

1. Open Settings → Optional metadata sync → Check API.
2. Click **Connect sync session**.
3. Enter an owner ID and the server `SYNC_TOKEN` at runtime.
4. The Worker returns an HttpOnly, SameSite=Lax, HMAC-signed cookie scoped to `/api`.
5. Use Push metadata / Pull metadata deliberately.

The token is not stored in browser storage or the bundle. Server AI and self-hosted TTS also require this session, preventing an open paid-provider proxy. Pulled documents without local binaries are added as `status: "missing"` placeholders; re-import the source file to read them.

## 5. Production build

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run preview
```

Output: `dist/`. Deploy `dist/` to Cloudflare Pages (or any static host that serves SPA fallback to `/index.html`). `public/_headers` is copied into `dist/_headers` by Vite.

Recommended Cloudflare Pages configuration:

- Build command: `npm run build`
- Build output: `dist`
- Node version: `22`
- Environment variables: only non-secret `VITE_API_BASE_URL=/api`, `VITE_AI_MODE`, `VITE_TTS_MODE`, `VITE_DICTIONARY_API`, `VITE_OLLAMA_BASE_URL`/`VITE_OLLAMA_MODEL` if needed.

## 6. Routing `/api` to the Worker

For cookie-based sync, route the Worker on the **same site** as Pages:

```bash
npm run worker:deploy
```

Then add a Cloudflare route such as `example.com/api/*` to the deployed Worker and keep `VITE_API_BASE_URL=/api`. Set `ALLOWED_ORIGIN` to `https://example.com`. A separate `workers.dev` origin can work for CLI bearer-token calls, but `SameSite=Lax` cookies are not a reliable cross-site browser auth mechanism.

## 7. Security headers and PWA

- `index.html` includes a CSP meta tag; `public/_headers` sets the response CSP and `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`.
- `frame-ancestors` and `X-Frame-Options` are intentionally omitted to avoid breaking preview/embedding environments; add them only after reviewing your hosting/iframe policy.
- COOP/COEP are not forced. Browser SpeechSynthesis and the current server TTS adapter do not need cross-origin isolation. If adding an in-browser WebGPU model worker, revisit headers and model download consent.
- `manifest.webmanifest` and `sw.js` cache the app shell/brand assets. API calls are never cached by the service worker. Increment `CACHE` in `sw.js` when releasing new shell assets.

## 8. Backup/restore

Settings → Local data & backup → choose whether to include original files/cached audio, then Export backup. The ZIP contains `backup.json` and optional `sources/` and `audio/` folders. Import keeps existing IDs, reports duplicates, and restores binary sources as `ArrayBuffer` records. Always export before clearing data or migrating browsers.

## 9. Troubleshooting

| Symptom | Action |
| --- | --- |
| AI answers are extractive | Connect a sync session and configure `AI_PROVIDER` + provider key on the Worker; otherwise local mode is intentional. |
| Server TTS export has no WAV | Browser SpeechSynthesis cannot be captured. Configure `TTS_ENDPOINT` and select self-hosted TTS, then prepare the job. |
| Worker health unavailable | Start `npm run worker:dev`, or deploy/route the Worker; browser-local features remain usable. |
| Dictionary lookup fails | Save the word manually; cached definitions and FSRS reviews still work offline. |
| Pulled document shows missing source | Re-import the original file; only metadata is synced. |
| PDF has no selectable text | It is likely scanned; OCR is not bundled. |
