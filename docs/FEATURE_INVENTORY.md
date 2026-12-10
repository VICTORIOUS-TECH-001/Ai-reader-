# Feature inventory

Status vocabulary: **working** = implemented and exercised by local code/tests; **partial** = useful but deliberately bounded; **prepared** = real adapter/schema/extension point requiring operator configuration; **later** = not shipped, no fake button.

| Feature | Status | Implementation | Boundary |
| --- | --- | --- | --- |
| Exact name/brand/background/orange | Working | `index.html`, `src/components/Logo.tsx`, `public/brand/*`, `src/styles/index.css`, `tailwind.config.js` | Supplied screenshots are retained as references. |
| Responsive 11-view shell | Working | `src/App.tsx` | Desktop sidebar, mobile drawer/bottom nav, More modal. |
| Persistent mini-player + Media Session | Working | `src/App.tsx`, `src/lib/tts/engine.ts` | Browser speech pause/resume depends on engine support. |
| Library import/search/sort | Working | `src/views/LibraryView.tsx`, `src/lib/importDoc.ts` | PDF/EPUB/TXT/MD/DOCX only. |
| Duplicate Replace/Keep both/Skip | Working | `src/components/ImportButton.tsx`, `src/lib/importDoc.ts` | Replace preserves progress when `replaceId` is supplied. |
| Soft delete/undo/trash/permanent delete | Working | `src/lib/db/localStore.ts`, `src/views/LibraryView.tsx` | Permanent delete requires confirmation. |
| PDF canvas + selectable text layer | Working | `src/lib/pdf/pdfEngine.ts`, `src/views/ReaderView.tsx` | Scanned PDFs without text need OCR (later). |
| PDF search/outline/page navigation | Working | `src/lib/pdf/pdfEngine.ts`, `src/views/ReaderView.tsx` | Search uses extracted text, not OCR. |
| EPUB/DOCX/TXT/MD reading | Partial | `src/lib/importDoc.ts`, `src/views/ReaderView.tsx` | Text-first; complex EPUB CSS/layout, DRM, DOCX tables/images are not reproduced. |
| Highlights/underlines/notes/bookmarks | Working | `src/views/ReaderView.tsx`, `src/lib/db/localStore.ts` | PDF boxes are normalized selection rectangles; reflow may shift them. |
| Themes/font/margins/line height | Working | `src/views/SettingsView.tsx`, `src/views/ReaderView.tsx` | Four themes. |
| Browser Read Aloud | Working | `src/lib/tts/speechSynthesis.ts` | Cannot be captured as WAV. |
| Resumable chunk jobs | Working | `src/lib/tts/engine.ts`, `src/lib/db/schema.ts` | Cursor, retry, cache and manifest in IndexedDB. |
| Server/Kokoro-ready TTS | Prepared | `src/lib/tts/kokoro.ts`, `worker/index.ts` | Requires user-operated endpoint and model licence review; no auto-download. |
| WAV/ZIP audio export | Working | `src/lib/audio/export.ts`, `src/lib/audio/wav.ts` | WAV only from real provider PCM; otherwise manifest + text ZIP. |
| RSVP speed reading | Working | `src/views/SpeedView.tsx`, `src/lib/text/tokenizer.ts` | Approximate pause model, not eye-tracking research. |
| Document-grounded AI + strict mode | Working | `src/lib/ai/*`, `src/views/AIView.tsx`, `worker/index.ts` | Server AI requires authenticated Worker session; local fallback is extractive. |
| GLM/OpenAI-compatible/Ollama | Prepared | `worker/index.ts`, `src/lib/ai/serverProvider.ts` | Provider keys/model endpoints configured server-side. |
| Smart Notes | Working | `src/views/NotesView.tsx`, `src/views/StudyView.tsx` | Markdown-style notes; no rich WYSIWYG editor. |
| Flashcards/quizzes/FSRS | Working | `src/views/StudyView.tsx`, `src/lib/srs/fsrs.ts` | Local generation is cloze/extractive; AI generation validated/falls back. |
| Dictionary/vocabulary SRS | Working | `src/lib/dict.ts`, `src/views/DictionaryView.tsx` | Dictionary API optional; timeout + persistent cache; manual save fallback. |
| Research Desk | Working | `src/views/ResearchView.tsx` | Crossref/OpenAlex optional; no fabricated bibliography. |
| Neon metadata sync | Prepared | `worker/index.ts`, `db/migrations/0001_init.sql`, `src/lib/db/neonSync.ts` | Requires Neon URL, `SYNC_TOKEN`, runtime connect; metadata only. |
| Backup/restore | Working | `src/lib/audio/export.ts`, `src/views/SettingsView.tsx` | Import keeps existing IDs; binary restore optional. |
| PWA/offline shell | Working | `public/manifest.webmanifest`, `public/sw.js`, `src/main.tsx` | Offline shell/assets; network services remain optional. |
| CSP/secure headers | Working | `index.html`, `public/_headers`, `worker/index.ts` | No `frame-ancestors`/COEP restrictions that would break previews or Ollama. |
| ESLint/CI/tests | Working | `eslint.config.js`, `.github/workflows/ci.yml`, `src/lib/__tests__/core.test.tsx` | Unit/integration-style tests; no browser E2E suite yet. |
| OCR | Later | Import warning in `src/lib/importDoc.ts` | No engine bundled, no fake button. |
| Mind maps, M4B chapters, handwriting, collaborative research | Later | Typed extension points in `src/types.ts` | Not shipped. |

## Prior review findings resolved

All 25 read-only review findings are mapped to concrete changes in [REVIEW_IMPLEMENTATION.md](REVIEW_IMPLEMENTATION.md).
