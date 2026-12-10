-- Fire Counsel AI Reader — Neon/Postgres metadata schema.
-- PDFs, chat history and audio binaries are NOT stored here.
-- Apply with: npm run db:init

CREATE TABLE IF NOT EXISTS documents (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  checksum TEXT,
  title TEXT NOT NULL,
  format TEXT NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  updated_at_ms BIGINT NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS documents_owner_updated_idx ON documents (owner_id, updated_at_ms DESC);
CREATE INDEX IF NOT EXISTS documents_owner_checksum_idx ON documents (owner_id, checksum);

CREATE TABLE IF NOT EXISTS reading_progress (
  owner_id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  page INTEGER,
  chapter TEXT,
  cfi_or_offset TEXT,
  percentage REAL NOT NULL DEFAULT 0,
  location JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, document_id)
);

CREATE TABLE IF NOT EXISTS bookmarks (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  page INTEGER,
  location JSONB NOT NULL DEFAULT '{}'::jsonb,
  selected_text TEXT,
  title TEXT NOT NULL DEFAULT '',
  note TEXT,
  colour TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS bookmarks_owner_document_idx ON bookmarks (owner_id, document_id);

CREATE TABLE IF NOT EXISTS annotations (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  document_hash TEXT,
  page INTEGER,
  chapter TEXT,
  cfi TEXT,
  quote TEXT NOT NULL,
  text_offsets JSONB,
  bounding_boxes JSONB,
  type TEXT NOT NULL,
  colour TEXT,
  note TEXT,
  anchor_context TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS annotations_owner_document_idx ON annotations (owner_id, document_id);

CREATE TABLE IF NOT EXISTS vocabulary_entries (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  word TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  phonetic TEXT,
  definition TEXT,
  source TEXT NOT NULL DEFAULT 'dictionary',
  context TEXT,
  document_id TEXT,
  page INTEGER,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  review_state JSONB,
  next_review_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS vocabulary_owner_due_idx ON vocabulary_entries (owner_id, next_review_at);

CREATE TABLE IF NOT EXISTS audiobooks (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  document_id TEXT NOT NULL,
  title TEXT NOT NULL,
  voice_id TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  status TEXT NOT NULL DEFAULT 'queued',
  total_duration_ms BIGINT NOT NULL DEFAULT 0,
  total_chunks INTEGER NOT NULL DEFAULT 0,
  completed_chunks INTEGER NOT NULL DEFAULT 0,
  output_format TEXT,
  manifest JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, id)
);

CREATE TABLE IF NOT EXISTS audio_chapters (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  audiobook_id TEXT NOT NULL,
  chapter_index INTEGER NOT NULL,
  title TEXT NOT NULL,
  source_start INTEGER,
  source_end INTEGER,
  audio_object_key TEXT,
  duration_ms BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  PRIMARY KEY (owner_id, id)
);

CREATE TABLE IF NOT EXISTS audio_chunks (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  chapter_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  text_hash TEXT NOT NULL,
  text TEXT NOT NULL,
  voice_id TEXT NOT NULL,
  settings_hash TEXT NOT NULL,
  audio_object_key TEXT,
  sample_rate INTEGER,
  duration_ms BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  retry_count INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS audio_chunks_owner_hash_idx ON audio_chunks (owner_id, text_hash, settings_hash);

CREATE TABLE IF NOT EXISTS study_notes (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  document_id TEXT,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  source_quote TEXT,
  page INTEGER,
  type TEXT NOT NULL DEFAULT 'manual',
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS study_notes_owner_document_idx ON study_notes (owner_id, document_id);

CREATE TABLE IF NOT EXISTS flashcards (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  document_id TEXT,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  source_reference TEXT,
  difficulty TEXT,
  due_at TIMESTAMPTZ,
  review_state JSONB,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS flashcards_owner_due_idx ON flashcards (owner_id, due_at);

CREATE TABLE IF NOT EXISTS quizzes (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  document_id TEXT,
  title TEXT NOT NULL,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, id)
);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  quiz_id TEXT NOT NULL,
  answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  score REAL,
  duration_ms BIGINT,
  topic_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, id)
);

CREATE TABLE IF NOT EXISTS ai_conversations (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  document_id TEXT,
  title TEXT NOT NULL,
  messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_references JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, id)
);

CREATE TABLE IF NOT EXISTS reading_sessions (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  document_id TEXT,
  mode TEXT NOT NULL,
  wpm INTEGER,
  words_presented INTEGER,
  words_completed INTEGER,
  comprehension_score REAL,
  duration_ms BIGINT NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, id)
);

CREATE TABLE IF NOT EXISTS user_preferences (
  owner_id TEXT PRIMARY KEY,
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
