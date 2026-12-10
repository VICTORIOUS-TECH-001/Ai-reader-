# Risk list

| Risk | Severity | Mitigation | Residual |
| --- | --- | --- | --- |
| Malicious EPUB/DOCX ZIP path or decompression bomb | High | Safe path validation, 1,000-entry cap, 120 MB uncompressed budget, 200 MB file cap, CRC check, XML parser error handling, DOMPurify 3.5.1. | Browser XML parser differences; keep budgets conservative. |
| XSS from untrusted document HTML | High | DOMPurify with no allowed tags/attributes for text extraction; React text nodes, no `dangerouslySetInnerHTML`; CSP. | Future rich EPUB rendering must re-review sanitization. |
| Paid AI/TTS endpoint abuse | High | Worker rate limit, signed session required for `/api/ai/chat` and `/api/tts/synthesize`, server-only keys, no silent paid fallback. | Per-IP memory rate limit is per isolate; use Cloudflare rate limiting/WAF for production scale. |
| Credential exposure | High | No `VITE_*` secrets, no Neon URL in client, HttpOnly signed cookie, Worker secrets via `wrangler secret put`, `.gitignore` excludes `.env*` and `.dev.vars`. | Operators must not paste secrets into committed files. |
| AI hallucination / false citations | High | Strict document-only instruction, `[sN]` markers mapped to exact excerpts, local extractive fallback, source snippets retained, no invented bibliography. | A hosted model can still ignore instructions; verify answers against shown sources. |
| Browser SpeechSynthesis export mismatch | Medium | Explicit `canCaptureAudio=false`, no silent WAV, export README explains boundary. | Users wanting WAV must configure a capture-capable endpoint. |
| IndexedDB quota / large PDFs | Medium | 200 MB import cap, storage estimate in Settings, backup size choice, binary assets as ArrayBuffer. | Browser quota policies vary; OPFS is a future option. |
| PDF render race / memory | Medium | AbortController, generation token, page cleanup, DPR capped at 2, single-page canvas view. | Very large/high-DPI pages may still be slow. |
| Annotation anchor drift after reflow | Medium | Store quote, page, normalized boxes and anchor context; soft delete. | EPUB reflow at different font sizes may shift highlights. |
| Mixed audio sample rates | Medium | Probe each blob, decode with Web Audio, resample through `OfflineAudioContext`, then encode one WAV. | Non-decodable formats require provider configuration to return WAV/PCM. |
| External research/dictionary outage | Low | `Promise.allSettled`, timeouts, cached dictionary results, manual vocabulary save, clear error messages. | Crossref/OpenAlex metadata quality is external. |
| Model/licence uncertainty | Medium | No model bundled or auto-downloaded; notices require operator licence review; provider-neutral endpoint. | Operator is responsible for chosen Kokoro/Ollama/GLM terms. |
| No browser E2E suite | Medium | jsdom tests for shell/import/AI/audio primitives, CI lint/typecheck/test/build. | Manual smoke test before release; Playwright recommended later. |
| Session cookie cross-site behaviour | Medium | Same-site `/api` route recommended, `SameSite=Lax`, `Secure` on HTTPS, CORS allowlist. | Separate `workers.dev` browser auth is not reliable; use CLI bearer token instead. |
| Cloudflare Workers Builds stale `WRANGLER_CI_MATCH_TAG` | Medium | Wrangler 4 honours `WRANGLER_CI_OVERRIDE_NAME`; `[assets]` and explicit deploy/preview commands; [CLOUDFLARE_BUILDS.md](CLOUDFLARE_BUILDS.md) documents reconnecting Git after a Worker rename/recreate. | Dashboard/account reconciliation cannot be automated from this repo; a stale tag still fails until the Git connection is refreshed. |
| CSP vs preview/embedding | Low | No `frame-ancestors`/`X-Frame-Options`; `worker-src 'self' blob:`, `wasm-unsafe-eval` only. | Tighten frame policy after hosting review. |
| Legacy data loss during upgrade | High | Additive Dexie versions, legacy `ownerId` backfill, legacy Blob fallback, backup/restore, no destructive migration. | Always export before manual version changes. |
| Inaccurate feature claims | High | Feature inventory, prepared/later labels, no fake buttons, no fabricated screenshots/deployments/performance. | Review status table each release. |
