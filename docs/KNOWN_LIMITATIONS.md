# Known limitations

- **OCR is not bundled.** Scanned PDFs with no text layer import with a warning; search, grounded AI and narration need selectable text.
- **Browser SpeechSynthesis cannot be exported as audio.** The OS/browser does not expose PCM. Browser-mode export contains `manifest.json`, `source.txt` and `README.txt`, never a silent WAV.
- **Kokoro/neural TTS is an adapter, not a bundled model.** A self-hosted `TTS_ENDPOINT` must return audio bytes. Model weights, WebGPU/WASM performance and licences are operator responsibilities.
- **Server AI is optional.** Without a configured/authenticated Worker, answers and study generation are deterministic extractive tools, not generative prose. Hosted models can still make mistakes; verify against displayed `[sN]` sources.
- **Ollama CORS is user-configured.** A local Ollama instance must allow the app origin; otherwise local fallback runs.
- **EPUB/DOCX are text-first.** Complex CSS, fixed-layout EPUB, DRM, tables, images, footnotes and exact pagination are not reproduced. DOCX headings/paragraphs are extracted; embedded objects are ignored.
- **PDF annotations are selection-rectangle overlays.** They are not embedded into the PDF file and can drift if the page is re-rendered at a different scale; quote, page and anchor context are stored.
- **No M4B/chapter audio encoding.** `AudioManifest`/`AudioChapter` model the data, but export is WAV-in-ZIP when real PCM exists.
- **Research Desk does not verify legal citations.** Crossref/OpenAlex records are external candidates; DOI/BibTeX parsing is minimal. Export and source cards preserve snippets rather than inventing metadata.
- **Neon is metadata-only.** Pulled documents without local binaries are placeholders. No cloud file/chat/audio sync.
- **Session cookies are same-site oriented.** Deploy the Worker behind `/api/*` on the Pages domain. Cross-site `workers.dev` cookie auth is not reliable; CLI bearer tokens are supported.
- **Cloudflare Workers Builds is operator-configured.** A stale `WRANGLER_CI_MATCH_TAG` after a Worker rename/recreate can fail deployment with a misleading name-mismatch error. See [CLOUDFLARE_BUILDS.md](CLOUDFLARE_BUILDS.md); the dashboard Git connection must be reconciled there.
- **Rate limiting is in-memory per Worker isolate.** Use Cloudflare WAF/rate limiting for production-scale abuse protection.
- **No browser E2E suite yet.** Tests cover core primitives, import/session/duplicate handling, local AI, WAV header and a jsdom shell render. CI runs lint, typecheck, tests and build.
- **No OPFS implementation yet.** Large binaries use IndexedDB `ArrayBuffer` records, not `window.localStorage`. OPFS remains a future storage backend.
- **PWA caches app shell only.** It does not cache external API responses or guarantee offline access to newly imported files that exceed browser quota.
- **No fabricated screenshots, deployments, uptime or performance claims.** Feature status is maintained in `docs/FEATURE_INVENTORY.md`.
