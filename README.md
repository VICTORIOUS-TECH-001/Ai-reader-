# Fire Counsel — Android AI Reader

A native **Kotlin + Jetpack Compose** local-first document reader rewritten from the original React web workspace.

## Features
- **Library**: Import PDF, EPUB, DOCX, TXT, and Markdown files via Android Storage Access Framework (no broad storage permissions). Always displays clickable document cards with search, status/format filters, collections, sorting, SHA-256 duplicate resolution, soft delete with Undo, and Trash.
- **Reader**: Crisp mobile PDF reading powered by Android `PdfRenderer` with white/sepia/night/twilight/console color modes, collapsible brightness bar, floating horizontal scroll lock toggle, continuous vertical & single-page modes, page scrubber slider, pinch-to-zoom, in-document search, table of contents, bookmarks, and reflowable text reader with passage actions (Highlight, Underline, Note, Bookmark, Define, Flashcard, Speak, RSVP, Ask AI, Copy).
- **Listen Vault**: Offline narration using Android `TextToSpeech` with persistent mini-player, speed slider, voice picker, and resumable chunk jobs stored in Room.
- **Fast Reader (RSVP)**: Optimal Recognition Point (ORP) highlighting, clause-aware pacing, WPM slider, and reading session logs.
- **Study & Reviews**: Offline FSRS spaced repetition scheduler with Again/Hard/Good/Easy grading, cloze flashcard generator, and MCQ quiz generator/runner.
- **Dictionary & Vocabulary**: Live `dictionaryapi.dev` lookup with persistent Room cache, manual fallback, and FSRS vocabulary reviews.
- **Smart Notes & Annotations**: Manual notes, Smart Notes generator, and document highlights viewer.
- **Research Desk**: Crossref & OpenAlex scholarly search, DOI/URL/BibTeX import, active document passage finder, source cards, and Markdown bibliography export.
- **Grounded AI**: Offline extractive Q&A with strict document-only mode and `[sN]` source citations.
- **Settings**: Dark/Light/Sepia/Contrast app themes, default reader color mode, daily reading goal, JSON backup export/restore, feature status honesty table, and clear local data.

## Build
- Kotlin + Jetpack Compose + Material 3 + Room + DataStore
- Minimum SDK 26 · Target SDK 36 · AGP 9.1.1
