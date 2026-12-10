/// <reference types="@cloudflare/workers-types" />

export interface Env {
  DATABASE_URL?: string;
  SYNC_TOKEN?: string;
  /** Long random secret for the separate Admin Studio. Set with `wrangler secret put`. */
  ADMIN_TOKEN?: string;
  /** Optional separate AES-GCM key for encrypting provider API keys in Neon.
   * If omitted, ADMIN_TOKEN is used as key material; rotating ADMIN_TOKEN then
   * makes previously stored provider keys unreadable. */
  RAG_CONFIG_KEY?: string;
  ALLOWED_ORIGIN?: string;
  AI_PROVIDER?: "local" | "glm" | "openai-compatible" | "ollama" | "rag";
  GLM_API_KEY?: string;
  GLM_BASE_URL?: string;
  GLM_MODEL?: string;
  OPENAI_COMPATIBLE_API_KEY?: string;
  OPENAI_COMPATIBLE_BASE_URL?: string;
  OPENAI_COMPATIBLE_MODEL?: string;
  OLLAMA_BASE_URL?: string;
  OLLAMA_MODEL?: string;
  TTS_ENDPOINT?: string;
  TTS_API_KEY?: string;
}
