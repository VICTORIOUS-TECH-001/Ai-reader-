# Verification results

Performed locally on 2026-12-09 (UTC) in `/home/user/Ai-reader-` on Node `v22.22.3` / npm `10.9.8`, after the Cloudflare Workers Builds follow-up and the dependency/deprecation-warning cleanup. These are actual command outputs, not estimates.

## 1. Clean install

```text
npm ci --no-audit --no-fund
added 418 packages in 10s
EXIT 0
```

A second `npm ci` was piped through `grep -i deprecated`; output was `NONE`. The earlier `whatwg-encoding@3.1.1`, `node-domexception@1.0.0`, `eslint@9.13.0`, `sourcemap-codec`, and `rollup-plugin-inject` warnings are gone after upgrading jsdom, ESLint, Vite, Vitest, typescript-eslint and Wrangler, plus `overrides` for `esbuild@0.28.2` and `formdata-node@6.0.3`.

## 2. Lint

```text
npm run lint
> eslint . --max-warnings 0
EXIT 0 — no errors or warnings
```

ESLint 10 introduced two new rules that were fixed in source: `preserve-caught-error` in `src/lib/dict.ts` (attach `{ cause: error }`) and `no-useless-assignment` in `src/lib/pdf/pdfEngine.ts` (remove an unused initializer). GitHub Actions was also moved to `actions/checkout@v7.0.1` / `actions/setup-node@v7.2.0`, which use the Node 24 action runtime and remove the "Node.js 20 is deprecated" annotation.

## 3. TypeScript

```text
npm run typecheck
> tsc --noEmit -p tsconfig.json && tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.worker.json
EXIT 0
```

The browser app, Vite/Node config, and Cloudflare Worker are type-checked.

## 4. Tests

```text
npm test
RUN v5.1.2
✓ src/lib/__tests__/core.test.tsx (12 tests) 375ms
Test Files 1 passed (1)
Tests 12 passed (12)
Duration 2.20s
EXIT 0
```

Covered: line-wrap repair, abbreviation-aware sentence splitting, tokenization/ORP/punctuation pauses, bounded deterministic chunking, SHA-256, ts-fsrs scheduling, WAV header, TXT import with IndexedDB binary asset, shared document session chunks/full text, duplicate Replace / Keep both, grounded local AI citations, local quiz generation, and a jsdom render of the application shell/navigation.

Vitest 5 removed the old `basic` reporter; use the default reporter (as CI does) or `--reporter=default`. The test run still prints `Warning: Please use the legacy build in Node.js environments.` from importing PDF.js in jsdom; this is a Node/jsdom capability notice, not a browser runtime failure.

## 5. Production build

```text
npm run build
> npm run typecheck && vite build
vite v7.3.8 building client environment for production...
✓ 1634 modules transformed
dist/index.html                                   1.31 kB │ gzip:   0.65 kB
dist/assets/cursor-editorTextHighlight-*.svg      5.40 kB │ gzip:   2.15 kB
dist/assets/pdf.worker.min-*.mjs             1,375.84 kB
dist/assets/index-*.css                        140.34 kB │ gzip:  29.21 kB
dist/assets/index-*.js                         952.94 kB │ gzip: 291.63 kB
✓ built in 5.29s
EXIT 0
```

No Rollup warnings. `dist/_headers` (648 bytes) is present after the build. Chunk-size warning threshold is intentionally 4,000 kB because PDF.js and the worker are substantial; consider code-splitting PDF.js by route in a later optimization.

## 6. Dependency audit

```text
npm audit --omit=dev
found 0 vulnerabilities
EXIT 0

npm audit
found 0 vulnerabilities
EXIT 0
```

Earlier dev-only advisories in `@eslint/plugin-kit`, `@vitest/mocker`, `esbuild`, `minimatch`, and `tinypool` were resolved by the toolchain upgrade and the two `overrides`. See [DEPENDENCY_AUDIT.md](DEPENDENCY_AUDIT.md).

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
