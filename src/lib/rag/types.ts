export type RagProviderName = "openai-compatible" | "anthropic" | "gemini";
export type RagEmbeddingProvider = "openai-compatible" | "gemini";
export type RagVisibility = "private" | "shared";
export type RagScope = "private" | "shared" | "all";

export interface RagSettings {
  systemPrompt: string;
  chatProvider: RagProviderName;
  embeddingProvider: RagEmbeddingProvider;
  chatModel: string;
  embeddingModel: string;
  temperature: number;
  topK: number;
  maxContextChars: number;
}

export interface RagProviderPublicConfig {
  provider: RagProviderName;
  baseUrl?: string;
  chatModel?: string;
  embeddingModel?: string;
  hasKey: boolean;
  keyHint?: string;
  updatedAt?: string;
}

export interface RagChunkInput {
  text: string;
  page?: number;
  chapter?: string;
  sourceReference?: string;
  location?: Record<string, unknown>;
}

export interface RagSource {
  id: string;
  documentId: string;
  sourceDocumentId?: string;
  title: string;
  excerpt: string;
  page?: number;
  chapter?: string;
  score: number;
  visibility: RagVisibility;
  citation: Record<string, unknown>;
}

export interface RagQueryResponse {
  answer: string;
  sources: RagSource[];
  provider: RagProviderName;
  model: string;
  usedSources: number;
}

export interface RagGenerateResponse {
  text: string;
  sources: RagSource[];
  provider: RagProviderName;
  model: string;
  usedSources: number;
}

export interface RagStatusDocument {
  sourceDocumentId: string;
  title: string;
  chunkCount: number;
  updatedAt: string;
}

export interface RagStatus {
  authenticated: boolean;
  configured: boolean;
  chatProvider?: RagProviderName;
  embeddingProvider?: RagEmbeddingProvider;
  documents: RagStatusDocument[];
  sharedChunks: number;
  adminStudio: string;
}

export interface RagIndexPayload {
  documentId: string;
  title: string;
  format?: string;
  hash?: string;
  metadata?: Record<string, unknown>;
  chunks: RagChunkInput[];
}

export interface RagIndexResult {
  documentId: string;
  chunkCount: number;
  model: string;
}

export interface RagQueryPayload {
  query: string;
  task?: string;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  documentIds?: string[];
  scope?: RagScope;
  strict?: boolean;
}

export interface RagGeneratePayload {
  task: string;
  format?: "text" | "json";
  documentIds?: string[];
  scope?: RagScope;
  strict?: boolean;
}
