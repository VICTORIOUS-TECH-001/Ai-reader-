# Review implementation map

The read-only review produced 25 prioritized findings. This document maps each to the implementation that resolves or explicitly bounds it.

| # | Finding | Resolution |
| --- | --- | --- |
| 1 | `VITE_*` secrets, client Neon URL, browser key storage | Removed all secret env names. `.env.example`, `src/vite-env.d.ts`, `src/lib/ai/providers.ts`, `src/lib/db/neonSync.ts`, `src/views/SettingsView.tsx`, `worker/index.ts` now use only non-secret client values; Worker holds `DATABASE_URL`, `SYNC_TOKEN`, provider keys. Runtime sync token → signed HttpOnly cookie. |
| 2 | Wrong AI citation index mapping | `src/lib/ai/manager.ts` labels excerpts `[s1]…[sN]` and parses those markers back to the same ordered chunk list; page numbers are labels, never array indexes. |
| 3 | TXT/MD `ensureChunks()` returned `[]` | `src/lib/docSession.ts` uses stored chunks/pageText and falls back to raw text; `src/lib/importDoc.ts` always populates chunks/fullText for text formats. Covered by `core.test.tsx`. |
| 4 | EPUB/DOCX declared but rejected | `src/lib/importDoc.ts` implements original EPUB OPF/spine and DOCX paragraph parsers with ZIP safety budgets; types/README updated. |
| 5 | Canvas-only PDF, no text layer/overlays | `src/lib/pdf/pdfEngine.ts` uses typed PDF.js `TextLayer`; `ReaderView.tsx` adds selection, search highlight and annotation overlay. |
| 6 | SpeechSynthesis exported silent WAV | `src/lib/tts/speechSynthesis.ts` declares `canCaptureAudio=false`; `src/lib/audio/export.ts` exports manifest/text ZIP only in browser mode and never creates silent audio. |
| 7 | Fake cache/resume/hardcoded 24k/empty textHash | `src/lib/tts/engine.ts` uses real `textHash`, `settingsHash`, per-chunk status/retry, persisted cursor, sample-rate probe, and content-addressed cache lookup. |
| 8 | Mixed sample-rate WAV / custom ZIP | `src/lib/audio/wav.ts` resamples via `OfflineAudioContext`; `src/lib/audio/export.ts` uses maintained JSZip and valid RIFF headers. Unit test checks header. |
| 9 | Ungrounded/unvalidated AI study generation, no offline generator | `src/lib/ai/local.ts` provides extractive answers/summaries/notes/cloze cards/quizzes; `manager.ts` validates JSON, retains source references, and falls back locally on provider failure. |
| 10 | No persistent mini-player/Media Session | `src/App.tsx` MiniPlayer persists across views; `engine.ts` sets Media Session metadata/actions. |
| 11 | Destructive delete/no undo | `LibraryView.tsx` soft-deletes with toast Undo, shows trash restore and confirms permanent deletion. |
| 12 | Duplicate imports silently skipped | `ImportButton.tsx` offers Replace/Keep both/Skip; `importDoc.ts` supports `replaceId` and unique keep-both IDs. Covered by tests. |
| 13 | No Dexie migrations/owner scope/master-prompt entities | `src/lib/db/schema.ts` retains v1 and adds v2/v3 upgrades with `ownerId`; `src/types.ts` and SQL migration add vocabulary, quizzes, attempts, conversations, sessions, audio chapters/chunks, progress, preferences. |
| 14 | Fake lint/minimal tests/no CI | Real ESLint flat config, 12 Vitest/jsdom tests, `.github/workflows/ci.yml` running lint/typecheck/test/build. |
| 15 | PDF.js `any`, render races, weak extraction/search | Typed `pdfjs-dist` wrappers, `AbortController` + generation token, `getTextContent` per page, outline resolution, `searchPDFPage`. |
| 16 | CDN Kokoro/fragile WebGPU/no consent/licence | No model/CDN/WebGPU download; `ServerTTSProvider` targets user-operated endpoint; notices require licence review; browser provider is default. |
| 17 | Wrong name/logo/background | Exact "Fire Counsel AI Reader" in `index.html`/README/package metadata; official supplied assets in `public/brand/`; orange/dark palette in CSS/Tailwind. |
| 18 | Desktop-only/a11y/prompt-confirm-alert/absolute menu | Responsive shell, keyboard shortcuts, focus-trapped `Modal`, `ConfirmDialog`, toast undo, accessible labels, no `window.prompt/confirm/alert`; selection toolbar uses bounded fixed positioning. |
| 19 | No PWA/CSP/offline shell | `manifest.webmanifest`, `sw.js`, service-worker registration in production, CSP meta + `_headers`, local-first operation. |
| 20 | Dictionary no timeout/persistent cache/vocab UI | `src/lib/dict.ts` uses AbortController/8s timeout and Dexie cache; `DictionaryView.tsx` adds save, list, delete, pronunciation and FSRS review. |
| 21 | Incomplete speed reader/legal citation handling | `tokenizer.ts` handles abbreviations, citations, hyphen wraps, ORP and punctuation pauses; `SpeedView.tsx` adds seek/WPM/session history/keyboard. |
| 22 | Inaccurate docs/env | README, `.env.example`, `THIRD_PARTY_NOTICES.md`, `docs/*` rewritten with honest status, no secret claims, no fabricated deployment. |
| 23 | Unused deps/`allowedHosts:true`/DX scripts | Removed `react-router-dom`, replaced permissive Vite config, real lint/test/build/typecheck/Worker/db scripts, CI. |
| 24 | Incomplete settings/partial library export | Full settings, health, runtime connect, push/pull, backup/restore, storage estimate, feature status, license modal; library exports text/annotations; full backup exports all typed tables. |
| 25 | Missing Dashboard/Fast Reader/Dictionary/Research/Quiz/Smart Notes | Eleven views in `src/App.tsx`; all listed views implemented in `src/views/` with real local actions. |

## Residual honest boundaries

Prepared/later items are not disguised as working: OCR, in-browser Kokoro model download, M4B chapter encoding, mind maps, rich EPUB layout fidelity, and browser E2E automation. See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).
