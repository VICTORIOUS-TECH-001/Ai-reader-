// AI provider abstraction — provider-neutral so the app can target GLM, an
// OpenAI-compatible gateway, or a local Ollama server without changing callers.
// API keys are NEVER sent to the browser bundle; they are injected at build time
// via env vars and (in production) should be proxied through a server.

export type AIProviderKind = "none" | "openai-compatible" | "ollama" | "glm";

export interface AIMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AIConfig {
  provider: AIProviderKind;
  baseUrl?: string; // for openai-compatible / glm / ollama
  apiKey?: string;
  model?: string;
}

export interface ChatOptions {
  signal?: AbortSignal;
  onToken?: (delta: string) => void;
}

export interface AIProvider {
  id: AIProviderKind;
  label: string;
  isLocal: boolean;
  /** True when no provider is configured (AI features are disabled). */
  disabled?: boolean;
  chat(messages: AIMessage[], opts?: ChatOptions): Promise<string>;
}
