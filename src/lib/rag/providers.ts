import { PROVIDER_DEFAULTS } from "./settings";
import type { RagProviderName } from "./types";

export interface ProviderRuntimeConfig {
  provider: RagProviderName;
  apiKey: string;
  baseUrl?: string;
  chatModel?: string;
  embeddingModel?: string;
}

export interface ProviderMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ProviderChatResult {
  text: string;
  provider: RagProviderName;
  model: string;
}

export interface ProviderEmbeddingResult {
  embeddings: number[][];
  model: string;
  provider: RagProviderName;
}

export interface ProviderChatOptions {
  temperature?: number;
  maxTokens?: number;
}

async function fetchWithTimeout(input: string, init: RequestInit, timeoutMs = 45_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function errorDetail(response: Response): Promise<string> {
  const text = await response.text().catch(() => "");
  return text.slice(0, 300) || `HTTP ${response.status}`;
}

function baseFor(config: ProviderRuntimeConfig): string {
  return (config.baseUrl || PROVIDER_DEFAULTS[config.provider].baseUrl).replace(/\/$/, "");
}

function chatModelFor(config: ProviderRuntimeConfig): string {
  return config.chatModel || PROVIDER_DEFAULTS[config.provider].chatModel;
}

function embeddingModelFor(config: ProviderRuntimeConfig): string {
  return config.embeddingModel || PROVIDER_DEFAULTS[config.provider].embeddingModel;
}

async function openAIChat(
  config: ProviderRuntimeConfig,
  system: string,
  messages: ProviderMessage[],
  options: ProviderChatOptions,
): Promise<ProviderChatResult> {
  const model = chatModelFor(config);
  const response = await fetchWithTimeout(`${baseFor(config)}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model,
      stream: false,
      temperature: options.temperature ?? 0.2,
      max_tokens: options.maxTokens ?? 1_024,
      messages: [{ role: "system", content: system }, ...messages],
    }),
  });
  if (!response.ok) throw new Error(`OpenAI-compatible provider returned ${response.status}: ${await errorDetail(response)}`);
  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string }; text?: string }>;
  };
  const text = data.choices?.[0]?.message?.content ?? data.choices?.[0]?.text ?? "";
  if (!text) throw new Error("OpenAI-compatible provider returned an empty response");
  return { text, provider: config.provider, model };
}

async function anthropicChat(
  config: ProviderRuntimeConfig,
  system: string,
  messages: ProviderMessage[],
  options: ProviderChatOptions,
): Promise<ProviderChatResult> {
  const model = chatModelFor(config);
  const response = await fetchWithTimeout(`${baseFor(config)}/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": config.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: options.maxTokens ?? 1_024,
      temperature: options.temperature ?? 0.2,
      system,
      messages,
    }),
  });
  if (!response.ok) throw new Error(`Anthropic provider returned ${response.status}: ${await errorDetail(response)}`);
  const data = (await response.json()) as { content?: Array<{ type?: string; text?: string }> };
  const text = (data.content ?? [])
    .filter((part) => part.type === "text" && typeof part.text === "string")
    .map((part) => part.text as string)
    .join("\n")
    .trim();
  if (!text) throw new Error("Anthropic provider returned an empty response");
  return { text, provider: config.provider, model };
}

function geminiModelPath(model: string): string {
  return model.startsWith("models/") ? model.slice("models/".length) : model;
}

async function geminiChat(
  config: ProviderRuntimeConfig,
  system: string,
  messages: ProviderMessage[],
  options: ProviderChatOptions,
): Promise<ProviderChatResult> {
  const model = chatModelFor(config);
  const modelPath = geminiModelPath(model);
  const response = await fetchWithTimeout(`${baseFor(config)}/models/${modelPath}:generateContent`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": config.apiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((message) => ({
        role: message.role === "assistant" ? "model" : "user",
        parts: [{ text: message.content }],
      })),
      generationConfig: {
        temperature: options.temperature ?? 0.2,
        maxOutputTokens: options.maxTokens ?? 1_024,
      },
    }),
  });
  if (!response.ok) throw new Error(`Gemini provider returned ${response.status}: ${await errorDetail(response)}`);
  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = (data.candidates?.[0]?.content?.parts ?? [])
    .map((part) => part.text ?? "")
    .filter(Boolean)
    .join("\n")
    .trim();
  if (!text) throw new Error("Gemini provider returned an empty response");
  return { text, provider: config.provider, model };
}

export async function chatWithProvider(
  config: ProviderRuntimeConfig,
  system: string,
  messages: ProviderMessage[],
  options: ProviderChatOptions = {},
): Promise<ProviderChatResult> {
  if (!config.apiKey) throw new Error("Provider API key is not configured");
  switch (config.provider) {
    case "openai-compatible":
      return openAIChat(config, system, messages, options);
    case "anthropic":
      return anthropicChat(config, system, messages, options);
    case "gemini":
      return geminiChat(config, system, messages, options);
    default:
      throw new Error(`Unsupported chat provider: ${String(config.provider)}`);
  }
}

function validateEmbeddings(embeddings: number[][], provider: RagProviderName): number[] {
  if (!embeddings.length) throw new Error(`${provider} returned no embeddings`);
  const dimensions = embeddings[0]?.length ?? 0;
  if (!dimensions || dimensions > 4_000) throw new Error(`${provider} returned an invalid embedding dimension`);
  for (const embedding of embeddings) {
    if (embedding.length !== dimensions || embedding.some((value) => !Number.isFinite(value))) {
      throw new Error(`${provider} returned inconsistent or non-finite embeddings`);
    }
  }
  return embeddings[0];
}

async function openAIEmbeddings(config: ProviderRuntimeConfig, texts: string[]): Promise<ProviderEmbeddingResult> {
  const model = embeddingModelFor(config);
  const response = await fetchWithTimeout(`${baseFor(config)}/embeddings`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({ model, input: texts }),
  });
  if (!response.ok) throw new Error(`Embedding provider returned ${response.status}: ${await errorDetail(response)}`);
  const data = (await response.json()) as { data?: Array<{ index?: number; embedding?: number[] }> };
  const sorted = [...(data.data ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const embeddings = sorted.map((item) => item.embedding ?? []).filter((item) => item.length > 0);
  validateEmbeddings(embeddings, config.provider);
  return { embeddings, model, provider: config.provider };
}

async function geminiEmbeddings(config: ProviderRuntimeConfig, texts: string[]): Promise<ProviderEmbeddingResult> {
  const model = embeddingModelFor(config);
  const modelPath = geminiModelPath(model);
  const response = await fetchWithTimeout(`${baseFor(config)}/models/${modelPath}:batchEmbedContents`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": config.apiKey,
    },
    body: JSON.stringify({
      requests: texts.map((text) => ({
        model: `models/${modelPath}`,
        content: { parts: [{ text }] },
      })),
    }),
  });
  if (!response.ok) throw new Error(`Gemini embedding provider returned ${response.status}: ${await errorDetail(response)}`);
  const data = (await response.json()) as { embeddings?: Array<{ values?: number[] }> };
  const embeddings = (data.embeddings ?? []).map((item) => item.values ?? []).filter((item) => item.length > 0);
  validateEmbeddings(embeddings, config.provider);
  return { embeddings, model, provider: config.provider };
}

export async function embedWithProvider(
  config: ProviderRuntimeConfig,
  texts: string[],
): Promise<ProviderEmbeddingResult> {
  if (!config.apiKey) throw new Error("Embedding provider API key is not configured");
  if (!texts.length) throw new Error("No texts to embed");
  if (config.provider === "anthropic") {
    throw new Error("Anthropic does not provide an embeddings API; choose OpenAI-compatible or Gemini for embeddings");
  }
  return config.provider === "gemini"
    ? geminiEmbeddings(config, texts)
    : openAIEmbeddings(config, texts);
}
