# Third-party notices & licences

Fire Counsel Reader is original code. It is **not** a copy of ReadEra, Awaaz,
OpenReader or ts-fsrs. Their *logic and UX patterns* were studied and reimplemented
independently, per the master engineering prompt.

## Runtime dependencies (npm)

| Package | Licence | Role |
| --- | --- | --- |
| react / react-dom | MIT | UI |
| react-router-dom | MIT | routing (optional) |
| zustand | MIT | state |
| dexie / dexie-react-hooks | Apache-2.0 | IndexedDB |
| @neondatabase/serverless | MIT | optional Neon sync |
| pdfjs-dist (Mozilla PDF.js) | Apache-2.0 | PDF rendering |
| lucide-react | ISC | icons |
| clsx | MIT | class names |
| ts-fsrs | MIT | FSRS spaced-repetition algorithm |
| kokoro-js | (loaded from CDN at runtime, not bundled) | Kokoro TTS wrapper |
| tailwindcss / postcss / autoprefixer | MIT | styling |
| vite / @vitejs/plugin-react / typescript / vitest | respective MIT | build & test |

`kokoro-js` and its model weights (e.g. `onnx-community/Kokoro-82M`) are loaded
from a CDN at runtime in the browser. Verify the current Kokoro model and voice
licences before any commercial use. If you self-host, point
`VITE_KOKORO_MODEL` / `VITE_KOKORO_REMOTE_URL` at your own endpoints.

## Reference projects (logic only, not bundled)

- **ReadEra** — product/UX reference for library, bookmarks, highlights, notes,
  reading progress. No ReadEra source, assets or branding is included.
- **Awaaz** (Coding-Moves) — MIT. Reference for browser read-aloud chunking/queue.
- **OpenReader** (richardr1126) — MIT. Reference for synchronized narration,
  manifest/export structure (WAV + VTT + JSON).
- **ts-fsrs** (open-spaced-repetition) — MIT. FSRS algorithm (used directly).

## Data & privacy

- PDFs, chat history and generated audio stay in the browser (IndexedDB).
- Neon, when configured, mirrors only lightweight document metadata.
- AI provider keys are build-time / server-side and never embedded in client logic
  that runs in an untrusted context.
