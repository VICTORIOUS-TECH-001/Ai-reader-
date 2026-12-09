# Fire Counsel Reader

A **local-first AI document reader** built in TypeScript. It combines a
professional, offline-capable reading experience with four engineering building
blocks, integrated with original code (not copied) guided by the logic of
well-known open-source projects:

| Capability | Inspired by | What we implemented |
| --- | --- | --- |
| Offline document reading, library, bookmarks, highlights, notes, progress | **ReadEra** | `src/lib/readera/features.ts` — ReadEra-style library querying, filters, sorting, duplicate detection, monotonic progress |
| Browser-based natural narration (Kokoro) | **Awaaz** | `src/lib/tts/*` — sentence chunking, sequential generation, caching, playback, fallback |
| Synchronized narration + audiobook export | **OpenReader** | `src/lib/audio/*` — segment-level word sync, WAV + WebVTT + JSON manifest, ZIP packaging |
| Intelligent spaced repetition | **ts-fsrs** | `src/lib/srs/fsrs.ts` — FSRS scheduling, Again/Hard/Good/Easy |

Branding: **Fire Counsel** — molten orange accent (`#ff6a1a`) on a deep "AI-space"
dark background. The provided logo PNG could not be inspected in this
environment, so an original SVG mark using the brand colours lives at
`public/fire-counsel-logo.svg`. Drop your real logo there to replace it.

---

## Architecture

- **Frontend:** Vite + React + TypeScript + Tailwind CSS.
- **Local storage (source of truth):** PDFs, chat history, annotations and
  generated audio live in the browser via **IndexedDB (Dexie)**. Settings and
  small metadata use `localStorage`/`kv`.
- **Cloud (optional):** **Neon (Postgres)** mirrors lightweight document
  *metadata* only when `VITE_NEON_DATABASE_URL` is configured. No PDFs or chat
  leave the device unless you enable cloud sync.
- **AI (optional):** a provider-neutral adapter (`src/lib/ai/*`) targeting
  OpenAI-compatible endpoints, **Ollama** (local) or **GLM** (Zhipu). No AI key
  is required to read, listen, or study.
- **TTS:** **Kokoro-82M** is loaded in-browser from a CDN via WASM/WebGPU
  (`kokoro-js` is imported at runtime, so the native `onnxruntime-node` binary is
  never pulled into the build). A device `SpeechSynthesis` fallback is included.

```
src/
  lib/
    text/        tokenizer + narration chunker + hashing
    pdf/         pdf.js wrapper (render, extract, search, outline)
    tts/         provider interface, Kokoro, SpeechSynthesis, engine
    audio/       WAV encoder, ZIP writer, sync timings, audiobook export
    srs/         FSRS wrapper (ts-fsrs)
    ai/          provider adapter + grounded retrieval/QA + study generation
    db/          Dexie schema, repositories, optional Neon sync
    readera/     ReadEra-style feature logic
    dict.ts      free Dictionary API lookup
    docSession.ts in-memory session for the open document
    importDoc.ts  file import + validation + duplicate detection
  store/         Zustand app store (theme, view, TTS, AI config)
  views/         Library, Reader, Listen, Study, AI, Settings
  components/    UI primitives + logo
```

## Getting started

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build to dist/
npm test           # vitest unit tests for core logic
```

### Environment (`.env.example`)

All variables are **optional**. The app is fully functional with none of them.

| Variable | Purpose |
| --- | --- |
| `VITE_NEON_DATABASE_URL` | Enable Neon metadata sync (server proxy recommended in prod) |
| `VITE_AI_PROVIDER` | `none` (default) \| `ollama` \| `glm` \| `openai-compatible` |
| `VITE_AI_BASE_URL` / `VITE_AI_API_KEY` / `VITE_AI_MODEL` | AI endpoint |
| `VITE_OLLAMA_BASE_URL` | local Ollama base URL |
| `VITE_GLM_BASE_URL` / `VITE_GLM_API_KEY` | GLM endpoint |
| `VITE_KOKORO_MODEL` / `VITE_KOKORO_REMOTE_URL` | Kokoro model / CDN override |

API keys are read at **build time** and never sent from untrusted client code; in
production proxy them through a server that holds the secret.

## Supported formats

- **PDF** (full: render, page nav, zoom, TOC/outline, search, text extraction,
  progress) — primary.
- **TXT / Markdown** (full: reading, TTS, AI, search).
- EPUB / DOCX: scaffolding imported but extraction is intentionally left as a
  documented next step to avoid shipping an unvetted parser.

## Acceptance highlights

- Reader opens a normal PDF without waiting for every page; pages render lazily.
- Read-aloud uses local Kokoro (no per-character cost) with a device fallback.
- Word-level highlighting is synchronized to generated audio; exports include
  WAV, subtitles (WebVTT) and a JSON manifest (OpenReader-style).
- Spaced repetition uses the real FSRS algorithm; due cards surface for review.
- AI answers cite the source document with `[p.N]` markers and jumpable
  citations (when an AI provider is configured).
- Everything works offline; user PDFs and chat history stay local.

## Tested

Unit tests cover: sentence segmentation, line-wrap repair, narration chunking
(contiguity + budget), WAV header correctness, FSRS due/scheduling behaviour,
and content-hash determinism. UI behaviour was verified by type-check and
production build; interactive browser flows should be manually QA'd per the
master prompt's checklist.

## Known limitations / honest notes

- True phoneme-level audio alignment is approximated by proportional word timing
  (browser Kokoro does not reliably expose per-word durations).
- EPUB/DOCX ingestion is scaffolded, not enabled.
- The device `SpeechSynthesis` path is a zero-install fallback and not a natural
  audiobook voice; its sync timing is approximate.
- Audiobook generation for very long books is sequential and runs on the user's
  device (CPU/GPU/memory/battery bound) — there is no unlimited hosted service.

See `THIRD_PARTY_NOTICES.md` for dependency and model licences.
