# Dependency audit

Audit performed on 2026-12-09 in this workspace: Node `v22.22.3`, npm `10.9.8`. Updated after the Wrangler 4 / Workers Builds follow-up; `engines.node` is now `>=22.12.0` and `.nvmrc` pins `22`.

## Commands and observed results

```text
npm audit --omit=dev --json
→ metadata.vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 }
→ exit code 0
```

Initial `dompurify@3.1.7` produced one high-severity production advisory group (`<=3.4.18`, multiple XSS bypasses). It was upgraded to `dompurify@3.5.1`; the production audit then reported zero vulnerabilities. `@types/dompurify` was removed because 3.5.1 ships its own TypeScript declarations.

After the toolchain upgrade, both `npm audit --omit=dev` and full `npm audit` report **0 vulnerabilities**. CI runs lint, typecheck, tests and build; the production audit remains the release gate. Earlier dev-only advisories in `@eslint/plugin-kit`, `@vitest/mocker`, `esbuild`, `minimatch`, and `tinypool` were resolved by upgrading ESLint, typescript-eslint, Vite, Vitest and jsdom, plus `overrides` for `esbuild@0.28.2` and `formdata-node@6.0.3`.

## Direct runtime dependencies

| Package | Version | License | Engine note |
| --- | --- | --- | --- |
| `@neondatabase/serverless` | 1.2.2 | MIT | Node >=19; Worker-side only. |
| `clsx` | 2.1.1 | MIT | — |
| `dexie` | 4.4.7 | Apache-2.0 | Browser IndexedDB. |
| `dexie-react-hooks` | 1.1.7 | Apache-2.0 | — |
| `dompurify` | 3.5.1 | MPL-2.0 OR Apache-2.0 | Ships types; no `@types` package needed. |
| `jszip` | 3.10.1 | MIT OR GPL-3.0-or-later | MIT option used. |
| `lucide-react` | 0.456.0 | ISC | — |
| `pdfjs-dist` | 4.10.38 | Apache-2.0 | Node >=20; browser worker bundled as asset. |
| `react` / `react-dom` | 18.3.1 | MIT | — |
| `ts-fsrs` | 4.5.2 | MIT | Node >=18; chosen deliberately because latest 6.x requires Node >=24. |
| `zustand` | 4.5.7 | MIT | — |

## Direct development dependencies

`@cloudflare/workers-types` 4.20241112.0 (MIT OR Apache-2.0), `@eslint/js` 10.0.1 (MIT), `@testing-library/jest-dom` 6.6.3 (MIT), `@testing-library/react` 16.0.1 (MIT), `@types/node` 22.20.7 (MIT), `@types/react` 18.3.32 (MIT), `@types/react-dom` 18.3.7 (MIT), `@vitejs/plugin-react` 4.7.0 (MIT), `autoprefixer` 10.7.1 (MIT), `eslint` 10.16.0 (MIT), `fake-indexeddb` 6.0.0 (Apache-2.0), `globals` 15.11.0 (MIT), `jsdom` 28.1.0 (MIT), `postcss` 8.5.34 (MIT), `tailwindcss` 3.4.19 (MIT), `typescript` 5.9.3 (Apache-2.0), `typescript-eslint` 8.75.0 (MIT), `vite` 7.3.8 (MIT), `vitest` 5.1.2 (MIT), `wrangler` 4.172.1 (MIT OR Apache-2.0).

`react-router-dom` was removed from the baseline because view state is managed by Zustand. `package-lock.json` pins transitive versions.

## Version strategy

- React 18 / TypeScript 5 are retained for compatibility with the imported baseline; Vite was upgraded to 7.3.8 and the app still builds cleanly.
- `ts-fsrs` deliberately remains 4.5.2: 6.x declares Node >=24 and would break this environment.
- `pdfjs-dist` stays on 4.x because the typed `TextLayer` integration and worker URL were verified against it.
- `dompurify` was upgraded within the same major version to clear security advisories.
- `wrangler` was upgraded from `3.83.0` to `4.172.1` for Workers Builds `WRANGLER_CI_OVERRIDE_NAME` handling, the current `wrangler preview` command, and `assets.run_worker_first` route patterns. Wrangler 4 requires Node >=22.12.0; `.nvmrc` pins `22`, GitHub Actions reads that file, and Cloudflare's build image defaults to Node 24.22.1.
- The dev toolchain was upgraded to ESLint 10.16.0, typescript-eslint 8.75.0, Vite 7.3.8, Vitest 5.1.2 and jsdom 28.1.0. `npm ci` no longer prints deprecation warnings (`whatwg-encoding`, `node-domexception`, `eslint@9.13.0`, `sourcemap-codec`, `rollup-plugin-inject`) and the full dependency audit is clean. `overrides` pin `esbuild@0.28.2` and `formdata-node@6.0.3` to avoid upstream advisories/deprecated transitive packages.
- `actions/checkout@v7.0.1` and `actions/setup-node@v7.2.0` use the Node 24 action runtime, removing GitHub's "Node.js 20 is deprecated" annotation.
- Neon RAG and the Admin Studio add **no new runtime or dev dependencies**: they use the existing `@neondatabase/serverless` client, WebCrypto, `fetch`, React and Vite multi-entry builds. External AI provider APIs are operator-configured services, not bundled packages.
- No CDN scripts, remote fonts, analytics, telemetry, or auto-downloaded model weights.

## Model and service licensing

No model weights are bundled. Browser voices come from the user's OS/browser. Kokoro-ready TTS, GLM, OpenAI-compatible endpoints and Ollama models are operator-configured and require separate licence/terms review. See [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
