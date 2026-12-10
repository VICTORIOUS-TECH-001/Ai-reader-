# Verification results

Performed locally on 2026-12-09 (UTC) in `/home/user/Ai-reader-` on Node `v22.22.3` / npm `10.9.8`, after the Cloudflare Workers Builds follow-up (Wrangler 4, Worker static assets, Node engine pin). These are actual command outputs, not estimates.

## 1. Clean install

```text
npm ci --no-audit --no-fund
added 453 packages in 12s
EXIT 0
```

Warnings shown: `whatwg-encoding@3.1.1`, `node-domexception@1.0.0`, and `eslint@9.13.0` are deprecated. They do not fail the install.

## 2. Lint

```text
npm run lint
> eslint . --max-warnings 0
EXIT 0 — no errors or warnings
```

## 3. TypeScript

```text
npm run typecheck
> tsc --noEmit -p tsconfig.json && tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.worker.json
EXIT 0
```

The browser app, Vite/Node config, and Cloudflare Worker are type-checked.

## 4. Tests

```text
npm test -- --reporter=basic
RUN v2.1.9
✓ src/lib/__tests__/core.test.tsx (12 tests) 240ms
Test Files 1 passed (1)
Tests 12 passed (12)
Duration 1.84s
EXIT 0
```

Covered: line-wrap repair, abbreviation-aware sentence splitting, tokenization/ORP/punctuation pauses, bounded deterministic chunking, SHA-256, ts-fsrs scheduling, WAV header, TXT import with IndexedDB binary asset, shared document session chunks/full text, duplicate Replace / Keep both, grounded local AI citations, local quiz generation, and a jsdom render of the application shell/navigation.

The test run prints `Warning: Please use the legacy build in Node.js environments.` from importing PDF.js in jsdom; this is a Node/jsdom capability notice, not a browser runtime failure.

## 5. Production build

```text
npm run build
> npm run typecheck && vite build
✓ 1638 modules transformed
dist/index.html                                   1.31 kB │ gzip:   0.65 kB
dist/assets/cursor-editorTextHighlight-*.svg      5.40 kB │ gzip:   2.15 kB
dist/assets/pdf.worker.min-*.mjs             1,375.84 kB
dist/assets/index-*.css                        140.42 kB │ gzip:  29.22 kB
dist/assets/index-*.js                         959.26 kB │ gzip: 291.03 kB
✓ built in 5.69s
EXIT 0
```

No Rollup warnings. `dist/_headers` (648 bytes) is present after the build. Chunk-size warning threshold is intentionally 4,000 kB because PDF.js and the worker are substantial; consider code-splitting PDF.js by route in a later optimization.

## 6. Dependency audit

```text
npm audit --omit=dev
found 0 vulnerabilities
EXIT 0
```

Initial `dompurify@3.1.7` had one high-severity production advisory group; upgrading to `3.5.1` cleared it. See [DEPENDENCY_AUDIT.md](DEPENDENCY_AUDIT.md). A full `npm audit` including dev dependencies reports pre-existing advisories in the ESLint/Vitest/Vite toolchain; the production audit is the release gate used here.

## 7. Wrangler 4 dry run

```text
npx wrangler deploy --dry-run --outdir /tmp/fc-wrangler-dry-run --config wrangler.toml
⛅️ wrangler 4.172.1
✨ Read 18 files from the assets directory /home/user/Ai-reader-/dist
Total Upload: 239.57 KiB / gzip: 63.68 KiB
Bindings: env.AI_PROVIDER ("local"), env.ALLOWED_ORIGIN ("")
--dry-run: exiting now.
EXIT 0
```

This confirms Wrangler 4 parses `wrangler.toml`, bundles `worker/index.ts`, and reads the Vite `dist/` assets. It does **not** authenticate to Cloudflare, call the Workers API, or prove that the dashboard's `WRANGLER_CI_MATCH_TAG` is current. See [CLOUDFLARE_BUILDS.md](CLOUDFLARE_BUILDS.md).

## 8. Preview smoke check

`npm run preview -- --port 4173` was started on `0.0.0.0`. Vite's preview host allowlist is configured for `.e2b.app`. Requests using the Arena preview host returned:

```text
/                               → HTTP 200, <title>Fire Counsel AI Reader</title>
/manifest.webmanifest           → HTTP 200
/brand/fire-counsel-logo.png    → HTTP 200
```

Vite preview does not apply `public/_headers` as response headers. Both Cloudflare Pages and Workers static assets do apply `dist/_headers`; verify the response CSP/security headers after deploying to either target.

## 9. Not claimed

- No production deployment was performed.
- No Cloudflare account, Workers Build, dashboard setting, `WRANGLER_CI_MATCH_TAG`, or build token was accessed or changed.
- No Neon database was contacted; migrations were not applied to production.
- No browser E2E/Playwright run, screenshot set, uptime measurement, or performance benchmark was performed.
- No live GLM/OpenAI-compatible/Ollama/Kokoro endpoint was exercised; those adapters are configuration-dependent and local fallback paths were tested instead.
