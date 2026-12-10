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

No original file bytes are sent to Neon. RAG indexing later sends extracted chunk text, not the source file. Password-protected PDF passwords remain in the import dialog/session only.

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
 → preferences.aiMode
    rag (default):
      → explicit "Index for AI" → POST /api/rag/index
          → Worker chunks text → embedding provider → pgvector rag_chunks in Neon
      → POST /api/rag/query or /api/rag/generate
          → Worker embeds query/task → scoped vector search
          → admin system prompt + [sN] sources → external chat provider
          → answer + RagSource[] → Citation[] → AIConversation → Dexie
    server / ollama / local (legacy or offline modes):
      → session.ensureChunks() → AIAssistant.retrieve() → top-k local excerpts
      → buildContext() labels excerpts [s1]…[sN]
      → POST /api/ai/chat, local Ollama URL, or deterministic local tools
      → answer + parsed [sN] citations → Dexie conversations
```

In `rag` mode the Worker retrieves from Neon, not from the browser's local excerpt list. Private chunks are filtered by `owner_id`; shared corpus chunks are visible to all authenticated readers. If no sources are found, the Worker says so instead of inventing an answer. Local extractive tools are used only when the user explicitly selects an offline mode; RAG errors are surfaced rather than silently replaced.

## Admin Studio

```
/admin.html (separate Vite HTML entry)
 → ADMIN_TOKEN → POST /api/admin/session → HttpOnly cookie at /api/admin
 → tabs:
    Prompt & models → admin_settings
    Provider keys → AES-GCM encrypt → admin_provider_configs (ciphertext + IV only)
    Shared corpus → chunk + embed → rag_documents/rag_chunks (visibility=shared)
    Site data → recent rows, whitelisted DELETE, owner purge
    Audit log → admin_audit_log
```

Provider plaintext keys are never returned by any endpoint. `RAG_CONFIG_KEY` (or `ADMIN_TOKEN` fallback) derives the AES-GCM key. Query text is not stored; `rag_query_log` keeps only owner, provider, model, source count and timestamp.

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
 → POST /api/sync/documents|notes, PUT /api/sync/progress (metadata fields
    only — fullText/pageText/chunks never leave the device; requests are
    size-batched by the client)
 → GET /api/sync/documents|notes|progress?since= (keyset pages, ≤500 rows,
    client follows nextSince until exhausted)
 → Neon 0001_init.sql tables
 → /api/rag/index|query|generate with owner_id + visibility scope
 → Neon 0002_rag_admin.sql RAG tables

Pull merge rules: documents are added as `status: "missing"` placeholders only
when the id is unknown locally; notes keep the local copy for ids that already
exist; reading progress applies the row with the newer `updatedAt`.

Admin Studio → runtime ADMIN_TOKEN → POST /api/admin/session
 → HMAC-signed HttpOnly cookie scoped to /api/admin
 → /api/admin/* config, corpus, site-data and audit tables

Export backup → ZIP: backup.json + optional sources/ and audio/
Import backup → keep existing IDs, restore missing records, restore binaries as ArrayBuffer
```

`autoSync` is only a stored preference; no background upload occurs. RAG indexing is also explicit: the reader must click **Index for AI** before document passages are written to Neon.
