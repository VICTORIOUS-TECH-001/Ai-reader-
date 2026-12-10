# Third-party notices — Fire Counsel AI Reader

This notice covers direct dependencies, studied reference projects, and optional models. Verify the licence of any self-hosted model before enabling it in production.

## Runtime dependencies

| Package | Installed version | License | Use |
| --- | --- | --- | --- |
| `@neondatabase/serverless` | 1.2.2 | MIT | Worker-side Neon SQL HTTP client. |
| `clsx` | 2.1.1 | MIT | Class composition. |
| `dexie` | 4.4.7 | Apache-2.0 | IndexedDB schema and queries. |
| `dexie-react-hooks` | 1.1.7 | Apache-2.0 | Live queries. |
| `dompurify` | 3.5.1 | MPL-2.0 OR Apache-2.0 | Sanitizing untrusted EPUB XHTML before text extraction. Upgraded from 3.1.7 to clear production audit advisories. |
| `jszip` | 3.10.1 | MIT OR GPL-3.0-or-later | EPUB/DOCX reading and ZIP backup/export. This project uses the MIT option. |
| `lucide-react` | 0.456.0 | ISC | Icons. |
| `pdfjs-dist` | 4.10.38 | Apache-2.0 | PDF rendering, text extraction and `TextLayer`. |
| `react` / `react-dom` | 18.3.1 | MIT | UI runtime. |
| `ts-fsrs` | 4.5.2 | MIT | Local FSRS scheduling. |
| `zustand` | 4.5.7 | MIT | UI/session state. |

## Development dependencies

`@cloudflare/workers-types` 4.20241112.0 (MIT OR Apache-2.0), `@eslint/js` 10.0.1 (MIT), `@testing-library/jest-dom` 6.6.3 (MIT), `@testing-library/react` 16.0.1 (MIT), `@types/node` 22.20.7 (MIT), `@types/react` 18.3.32 (MIT), `@types/react-dom` 18.3.7 (MIT), `@vitejs/plugin-react` 4.7.0 (MIT), `autoprefixer` 10.7.1 (MIT), `eslint` 10.16.0 (MIT), `fake-indexeddb` 6.0.0 (Apache-2.0), `globals` 15.11.0 (MIT), `jsdom` 28.1.0 (MIT), `postcss` 8.5.34 (MIT), `tailwindcss` 3.4.19 (MIT), `typescript` 5.9.3 (Apache-2.0), `typescript-eslint` 8.75.0 (MIT), `vite` 7.3.8 (MIT), `vitest` 5.1.2 (MIT), `wrangler` 4.172.1 (MIT OR Apache-2.0).

Versions reflect `npm ci` in this workspace on 2026-12-09; `package-lock.json` is authoritative.

## Reference projects studied

- **Awaaz** — MIT, Copyright 2026 Coding Moves. Studied for clause-aware chunk sizes, first-chunk bounds, one-in-flight generation, prefetch, AudioBuffer cache and SpeechSynthesis fallback concepts. No source copied.
- **OpenReader** — MIT, Copyright 2025 Richard Roberson. Studied for content-addressed segment audio, manifests, job snapshots, canonical plan order, retry/provider-failure handling and export boundaries. No source copied.
- **ts-fsrs** — MIT, Copyright 2026 Open Spaced Repetition. Used as the runtime scheduler dependency; the wrapper in `src/lib/srs/fsrs.ts` is original.
- **ReadEra** — product/UX reference only. No source, private implementation, logos, brand identity, proprietary assets or exact screens copied.
- **`VICTORIOUS-TECH-001/aipdfreader`** — separate Next.js 16 application inspected for preservation/compatibility: Web Speech read aloud, RSVP, GLM summary proxy, Smart Notes, Listen Vault, Neon accounts/sessions/notes/vault_items. Its source was not imported into this Vite app.
- **`VICTORIOUS-TECH-001/Fire-counsel-`** — official Fire Counsel logo/flame assets and orange/dark palette references copied into `public/brand/`. Supplied screenshots were also copied as brand references.

## Models and external services

- No large model is bundled or automatically downloaded.
- Browser SpeechSynthesis uses voices supplied by the user's browser/OS; their terms are governed by that browser/OS.
- Kokoro-ready TTS requires a user-operated `TTS_ENDPOINT`. Kokoro model weights/terms are not verified or bundled here; review the selected model's licence before deployment.
- GLM / OpenAI-compatible legacy endpoints are user-configured paid or hosted services; their keys remain in Worker secrets.
- Neon RAG supports operator-configured OpenAI-compatible, Anthropic and Gemini APIs. Keys are entered in `/admin.html`, encrypted with WebCrypto AES-GCM, and stored in Neon; no provider SDK is bundled. Each provider's terms, model licence and data-processing policy remain the operator's responsibility.
- Ollama models are user-installed; each model's own licence applies.
- Dictionary definitions come from `dictionaryapi.dev`; Crossref and OpenAlex are optional research lookups. External records are clearly separated from document evidence.

## Brand assets

`public/brand/fire-counsel-logo.png`, `public/brand/dark-ai-source.png`, `public/brand/fire-counsel-192.png`, `public/brand/fire-counsel-512.png`, and `public/brand/fire-counsel-flame.png` are supplied or official Fire Counsel assets. `public/brand/dark-ai-background.jpg` and `public/brand/apple-touch-icon.png` are derived locally from those assets.
