import type { RagEmbeddingProvider, RagProviderName, RagSettings } from "./types";

export const DEFAULT_SYSTEM_PROMPT =
  "You are Fire Counsel AI Reader's document-grounded study assistant. Be precise, concise and legally careful. Never invent page numbers, cases, statutes, quotations, or bibliographic details.";

export const DEFAULT_RAG_SETTINGS: RagSettings = {
  systemPrompt: DEFAULT_SYSTEM_PROMPT,
  chatProvider: "openai-compatible",
  embeddingProvider: "openai-compatible",
  chatModel: "gpt-4o-mini",
  embeddingModel: "text-embedding-3-small",
  temperature: 0.2,
  topK: 6,
  maxContextChars: 12_000,
};

export const PROVIDER_DEFAULTS: Record<RagProviderName, { baseUrl: string; chatModel: string; embeddingModel: string }> = {
  "openai-compatible": {
    baseUrl: "https://api.openai.com/v1",
    chatModel: "gpt-4o-mini",
    embeddingModel: "text-embedding-3-small",
  },
  anthropic: {
    baseUrl: "https://api.anthropic.com/v1",
    chatModel: "claude-3-5-sonnet-latest",
    embeddingModel: "",
  },
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    chatModel: "gemini-2.0-flash",
    embeddingModel: "text-embedding-004",
  },
};

export const RAG_PROVIDER_NAMES: RagProviderName[] = ["openai-compatible", "anthropic", "gemini"];
export const RAG_EMBEDDING_PROVIDERS: RagEmbeddingProvider[] = ["openai-compatible", "gemini"];

export function isRagProviderName(value: unknown): value is RagProviderName {
  return typeof value === "string" && RAG_PROVIDER_NAMES.includes(value as RagProviderName);
}

export function isRagEmbeddingProvider(value: unknown): value is RagEmbeddingProvider {
  return typeof value === "string" && RAG_EMBEDDING_PROVIDERS.includes(value as RagEmbeddingProvider);
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

export function normalizeSettings(input: unknown): RagSettings {
  const raw = (input && typeof input === "object" ? input : {}) as Partial<RagSettings>;
  const systemPrompt = typeof raw.systemPrompt === "string" && raw.systemPrompt.trim()
    ? raw.systemPrompt.trim().slice(0, 4_000)
    : DEFAULT_SYSTEM_PROMPT;
  return {
    systemPrompt,
    chatProvider: isRagProviderName(raw.chatProvider) ? raw.chatProvider : DEFAULT_RAG_SETTINGS.chatProvider,
    embeddingProvider: isRagEmbeddingProvider(raw.embeddingProvider)
      ? raw.embeddingProvider
      : DEFAULT_RAG_SETTINGS.embeddingProvider,
    chatModel: typeof raw.chatModel === "string" && raw.chatModel.trim()
      ? raw.chatModel.trim().slice(0, 120)
      : DEFAULT_RAG_SETTINGS.chatModel,
    embeddingModel: typeof raw.embeddingModel === "string" && raw.embeddingModel.trim()
      ? raw.embeddingModel.trim().slice(0, 120)
      : DEFAULT_RAG_SETTINGS.embeddingModel,
    temperature: clamp(raw.temperature, 0, 1, DEFAULT_RAG_SETTINGS.temperature),
    topK: Math.round(clamp(raw.topK, 1, 12, DEFAULT_RAG_SETTINGS.topK)),
    maxContextChars: Math.round(clamp(raw.maxContextChars, 2_000, 24_000, DEFAULT_RAG_SETTINGS.maxContextChars)),
  };
}
