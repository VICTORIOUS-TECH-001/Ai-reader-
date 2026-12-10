# Verification results

## Update 2026-12-10 (UTC) — after the bug-fix batch

Re-run locally in `/home/user/Ai-reader-` on Node `v22.22.3` / npm `10.9.8`
after the fixes for: TTS pause/resume, Dexie `collectionMemberships` primary
key, local-store purge gaps, EPUB href resolution, Worker error leaking /
constant-time token checks / bounded rate limiter, batched Neon transactions,
metadata-only paginated sync, service-worker cache strategy, and the
migration-runner splitter/ledger. Actual outputs:

```text
npm ci --no-audit --no-fund   EXIT 0
npm run lint                  EXIT 0  (eslint . --max-warnings 0)
npm run typecheck             EXIT 0  (all three tsconfig projects)
npm test                      EXIT 0  — 8 files, 70 tests passed
npm run build                 EXIT 0  — dist/index.html + dist/admin.html
npx wrangler deploy --dry-run --config wrangler.toml
                              EXIT 0  — Worker bundled, 299.64 KiB upload
```

New coverage in this batch: `worker/__tests__/http.test.ts` (session signing,
owner/bearer auth, constant-time compare, rate limiting incl. bounded-memory
flood, CORS allowlist, payload limits), `worker/__tests__/routes.test.ts`
(health/session/admin/rag gates, 400/401/403/404/413/503 mapping),
`src/lib/__tests__/ttsEngine.test.ts` (pause/resume/seek/stop against a fake
SpeechSynthesis), `src/lib/__tests__/localStore.test.ts` (clear-all,
dependent-row purge, legacy owner scoping, multi-document collections),
`src/lib/__tests__/importDoc.test.ts` (percent-encoded/fragment EPUB hrefs,
archive-root escapes). The migration splitter was exercised against strings
containing `;` inside quotes, `--` comments and `DO $$`/`$fn$` blocks.

---

The original verification below was performed on 2026-12-09 (UTC) in `/home/user/Ai-reader-` on Node `v22.22.3` / npm `10.9.8`, after the Cloudflare Workers Builds follow-up, dependency/deprecation-warning cleanup, and the Neon RAG / Admin Studio implementation. These are actual command outputs, not estimates.

## 1. Clean install

```text
npm ci --no-audit --no-fund
added 418 packages in 11s
EXIT 0
```

A second `npm ci` was piped through `grep -i deprecated`; output was `NONE`. The earlier `whatwg-encoding@3.1.1`, `node-domexception@1.0.0`, `eslint@9.13.0`, `sourcemap-codec`, and `rollup-plugin-inject` warnings are gone after upgrading jsdom, ESLint, Vite, Vitest, typescript-eslint and Wrangler, plus `overrides` for `esbuild@0.28.2` and `formdata-node@6.0.3`.

## 2. Lint

```text
npm run lint
> eslint . --max-warnings 0
EXIT 0 — no errors or warnings
```

ESLint 10 introduced two new rules that were fixed in source: `preserve-caught-error` in `src/lib/dict.ts` (attach `{ cause: error }`) and `no-useless-assignment` in `src/lib/pdf/pdfEngine.ts` (remove an unused initializer). GitHub Actions was moved to `actions/checkout@v7.0.1` / `actions/setup-node@v7.2.0`, which use the Node 24 action runtime and remove the "Node.js 20 is deprecated" annotation. All new `src/lib/rag/*`, `src/admin/*`, and `worker/rag.ts` files pass the same flat config.

## 3. TypeScript

```text
npm run typecheck
> tsc --noEmit -p tsconfig.json && tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.worker.json
EXIT 0
```

The browser app, Vite/Node config, Cloudflare Worker, and the shared RAG modules included by `tsconfig.worker.json` are type-checked. `admin.html` is a second Vite entry with its own `src/admin/main.tsx`.

## 4. Tests

```text
npm test
RUN v5.1.2
✓ src/lib/__tests__/rag.test.ts (13 tests)
✓ src/lib/__tests__/core.test.tsx (12 tests)
✓ src/lib/__tests__/adminStudio.test.tsx (1 test)
Test Files 3 passed (3)
Tests 26 passed (26)
Duration 4.99s
EXIT 0
```

Covered: line-wrap repair, abbreviation-aware sentence splitting, tokenization/ORP/punctuation pauses, bounded deterministic chunking, SHA-256, ts-fsrs scheduling, WAV header, TXT import with IndexedDB binary asset, shared document session chunks/full text, duplicate Replace / Keep both, grounded local AI citations, local quiz generation, a jsdom render of the application shell/navigation, RAG chunking, settings normalization, strict prompt construction, source selection, AES-GCM key round-trip and wrong-secret failure, masked key hints, OpenAI-compatible / Anthropic / Gemini chat request shapes, OpenAI-compatible / Gemini embeddings, Anthropic embedding rejection, and the Admin Studio login screen.

The test run prints `Warning: Please use the legacy build in Node.js environments.` from importing PDF.js in jsdom; this is a Node/jsdom capability notice, not a browser runtime failure. Vitest 5 removed the old `basic` reporter; CI uses the default reporter.

## 5. Production build

```text
npm run build
> npm run typecheck && vite build
vite v7.3.8 building client environment for production...
✓ 1641 modules transformed
dist/admin.html                                   1.17 kB │ gzip:   0.60 kB
dist/index.html                                   1.38 kB │ gzip:   0.67 kB
dist/assets/cursor-editorTextHighlight-*.svg      5.40 kB │ gzip:   2.15 kB
dist/assets/pdf.worker.min-*.mjs             1,375.84 kB
dist/assets/admin-*.css                           6.26 kB │ gzip:   1.80 kB
dist/assets/main-*.css                          140.34 kB │ gzip:  29.21 kB
dist/assets/admin-*.js                           19.80 kB │ gzip:   5.66 kB
dist/assets/client-*.js                         142.73 kB │ gzip:  45.99 kB
dist/assets/main-*.js                           812.36 kB │ gzip: 246.25 kB
✓ built in 5.64s
EXIT 0
```

No Rollup warnings. `dist/_headers` (687 bytes) is present after the build and marks `/admin.html` as `Cache-Control: no-store`. Chunk-size warning threshold is intentionally 4,000 kB because PDF.js and the worker are substantial; consider code-splitting PDF.js by route in a later optimization.

## 6. Dependency audit

```text
npm audit --omit=dev
found 0 vulnerabilities
EXIT 0

npm audit
found 0 vulnerabilities
EXIT 0
```

Earlier dev-only advisories in `@eslint/plugin-kit`, `@vitest/mocker`, `esbuild`, `minimatch`, and `tinypool` were resolved by the toolchain upgrade and the two `overrides`. Neon RAG and the Admin Studio add no new packages. See [DEPENDENCY_AUDIT.md](DEPENDENCY_AUDIT.md).

## 7. Wrangler 4 dry run

```text
npx wrangler deploy --dry-run --outdir /tmp/fc-wrangler-dry-run --config wrangler.toml
⛅️ wrangler 4.172.1
✨ Read 22 files from the assets directory /home/user/Ai-reader-/dist
Total Upload: 290.85 KiB / gzip: 74.18 KiB
Bindings: env.AI_PROVIDER ("rag"), env.ALLOWED_ORIGIN ("")
--dry-run: exiting now.
EXIT 0
```

This confirms Wrangler 4 parses `wrangler.toml`, bundles `worker/index.ts` + `worker/rag.ts`, and reads both `dist/index.html` and `dist/admin.html` assets. It does **not** authenticate to Cloudflare, call the Workers API, or prove that the dashboard's `WRANGLER_CI_MATCH_TAG` is current. See [CLOUDFLARE_BUILDS.md](CLOUDFLARE_BUILDS.md).

## 8. Preview smoke check

`npm run preview -- --port 4173` was started on `0.0.0.0`. Vite's preview host allowlist is configured for `.e2b.app`. Requests using the Arena preview host returned:

```text
/                               → HTTP 200, <title>Fire Counsel AI Reader</title>
/manifest.webmanifest           → HTTP 200
/brand/fire-counsel-logo.png    → HTTP 200
```

Vite preview does not apply `public/_headers` as response headers. Both Cloudflare Pages and Workers static assets do apply `dist/_headers`; verify the response CSP/security headers after deploying to either target. The reader service worker explicitly excludes `/admin.html` from its offline shell cache.

## 9. RAG / Admin Studio verification boundaries

- Provider adapters are unit-tested with mocked `fetch`; no live OpenAI-compatible, Anthropic, Gemini, GLM, Ollama or Kokoro endpoint was called.
- `db/migrations/0002_rag_admin.sql` and `scripts/db-init.mjs` were written and reviewed, but no Neon database was contacted and no migration was applied to production.
- The Admin Studio login screen is rendered in jsdom; no browser E2E/Playwright run, screenshot set, uptime measurement, or performance benchmark was performed.
- No production deployment, Cloudflare Workers Build, dashboard setting, build token, `ADMIN_TOKEN`, `RAG_CONFIG_KEY`, or `WRANGLER_CI_MATCH_TAG` was accessed or changed.
- No screenshots, deployments, uptime or performance claims are fabricated.
