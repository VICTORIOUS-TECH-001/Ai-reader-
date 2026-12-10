-- Fire Counsel AI Reader — Neon RAG + Admin Studio schema.
-- Apply with: npm run db:init (runs every db/migrations/*.sql in order).
-- Requires the pgvector extension, which Neon provides. A bare `vector`
-- column allows different embedding dimensions per provider/model; exact
-- cosine search is used because an ANN index needs a fixed dimension.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS admin_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_provider_configs (
  provider TEXT PRIMARY KEY CHECK (provider IN ('openai-compatible', 'anthropic', 'gemini')),
  base_url TEXT,
  chat_model TEXT,
  embedding_model TEXT,
  encrypted_api_key TEXT,
  encryption_iv TEXT,
  key_hint TEXT,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_audit_log (
  id BIGSERIAL PRIMARY KEY,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_audit_log_created_idx ON admin_audit_log (created_at DESC);

CREATE TABLE IF NOT EXISTS rag_documents (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'shared')),
  source_document_id TEXT,
  title TEXT NOT NULL,
  source_format TEXT,
  source_hash TEXT,
  chunk_count INTEGER NOT NULL DEFAULT 0,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rag_documents_owner_visibility_idx ON rag_documents (owner_id, visibility, updated_at DESC);
CREATE INDEX IF NOT EXISTS rag_documents_source_idx ON rag_documents (source_document_id);

CREATE TABLE IF NOT EXISTS rag_chunks (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES rag_documents(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'shared')),
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  citation JSONB NOT NULL DEFAULT '{}'::jsonb,
  embedding_model TEXT,
  embedding_dimensions INTEGER,
  embedding vector,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rag_chunks_document_idx ON rag_chunks (document_id, chunk_index);
CREATE INDEX IF NOT EXISTS rag_chunks_visibility_idx ON rag_chunks (visibility, owner_id);
CREATE INDEX IF NOT EXISTS rag_chunks_dimensions_idx ON rag_chunks (embedding_dimensions);

CREATE TABLE IF NOT EXISTS rag_query_log (
  id BIGSERIAL PRIMARY KEY,
  owner_id TEXT NOT NULL,
  provider TEXT,
  model TEXT,
  source_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rag_query_log_owner_created_idx ON rag_query_log (owner_id, created_at DESC);
