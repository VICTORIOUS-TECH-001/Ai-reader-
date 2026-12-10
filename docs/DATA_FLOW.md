# Data-flow map

## Import

```
File
 → detectFormat() + size/MIME checks
 → SHA-256(source bytes)
 → duplicate lookup / Replace / Keep both / Skip
 → format parser
    PDF → PDF.js getTextContent → pageText + chunks + outline
    EPUB → JSZip → safe OPF/spine → DOMPurify → chapter text
    DOCX → JSZip → word/document.xml → paragraphs + headings
    TXT/MD → TextDecoder → normalized pages/paragraphs
 → StoredDocument metadata/chunks/fullText → Dexie documents
 → original bytes as ArrayBuffer → Dexie binaryAssets
 → optional metadata push → Worker → Neon documents.metadata
```

No file bytes are sent to Neon. Password-protected PDF passwords remain in the import dialog/session only.

## Reading and annotation

```
Library.open → session.open(id)
 → binaryAssets ArrayBuffer → Blob → PDF.js document proxy
 → canvas + TextLayer + annotation overlay
 → selection → Annotation/Bookmark/Note/Flashcard/AI seed/RSVP seed/Dictionary seed
 → Dexie tables (ownerId scoped)
 → debounced ReadingProgress → Dexie documents.progress
 → optional pushProgress → Neon reading_progress
```

Non-PDF documents use `fullText`/`pageText` directly, with scroll-derived progress.

## Grounded AI

```
Question / quick action
 → session.ensureChunks()
 → AIAssistant.retrieve() → top-k excerpts
 → buildContext() labels excerpts [s1]…[sN] with real page/chapter labels
 → provider
    local: localAnswer/localSummary/localFlashcards/localQuiz
    server: POST /api/ai/chat with excerpts + strict-mode instruction
    ollama: POST user-configured local Ollama URL
 → answer + parsed [sN] citations
 → AIConversation → Dexie conversations
```

If the server is unavailable, deterministic local extractive tools run; the response says server AI was unavailable. No external knowledge is presented as document evidence.

## Narration

```
Document text → chunkText()/chunkDocument()
 → textHash + settingsHash
 → Audiobook + AudioChunk rows in Dexie
 → cache lookup by (settingsHash, textHash)
 → provider
    browser: SpeechSynthesisUtterance per chunk, cursor saved in meta
    server: POST /api/tts/synthesize → Blob → sampleRate/duration probe → Dexie audioChunks.audioBlob
 → retry/error state + manifest
 → playback: sequential utterances or HTMLAudioElement object URLs
 → export: manifest.json + source.txt + README.txt; audiobook.wav only when all chunks have real PCM
```

Browser speech audio is never fabricated. Mixed sample rates are resampled through `OfflineAudioContext` before WAV concatenation.

## Study and SRS

```
Selection / document excerpts
 → local or AI-generated notes, flashcards, quizzes
 → Dexie notes/flashcards/quizzes
 → dueCards() → review UI → ts-fsrs schedule()
 → updated card/dueAt/nextReviewAt → Dexie
```

Quiz attempts are stored locally with answers and score. Vocabulary follows the same loop through `DictionaryView`.

## Research

```
Active document passage search → SourceReference(documentId,page,snippet) → Dexie meta
DOI/URL/BibTeX → Crossref parser or local parser → SourceReference
Title search → Crossref/OpenAlex (Promise.allSettled) → candidate cards → Dexie meta
Export → Markdown bibliography
```

External results are labelled "External"; document passages are labelled "Document".

## Sync and backup

```
Settings → runtime SYNC_TOKEN → POST /api/session
 → HMAC-signed HttpOnly cookie (owner + expiry)
 → /api/sync/documents|progress|notes with owner_id
 → Neon 0001_init.sql tables

Export backup → ZIP: backup.json + optional sources/ and audio/
Import backup → keep existing IDs, restore missing records, restore binaries as ArrayBuffer
```

`autoSync` is only a stored preference; no background upload occurs.
