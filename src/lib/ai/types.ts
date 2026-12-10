// Provider-neutral AI types. Secrets are never part of client configuration:
// legacy GLM / OpenAI-compatible / Ollama keys live in the Cloudflare Worker env;
// RAG provider keys are entered in Admin Studio and stored encrypted in Neon.
import type { Citation } from "@/types";

export type AIProviderKind = "local" | "server" | "ollama" | "rag";

export interface AIMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface AIConfig {
  mode: AIProviderKind;
  endpoint: string;
  ollamaBaseUrl?: string;
  model?: string;
  documentId?: string;
  documentOnly: boolean;
  label: string;
}

export interface ChatOptions {
  signal?: AbortSignal;
  onToken?: (delta: string) => void;
  context?: string;
  documentOnly?: boolean;
  task?: string;
}

export interface DetailedChatResult {
  answer: string;
  citations?: Citation[];
}

export interface AIProvider {
  id: AIProviderKind;
  mode: AIProviderKind;
  label: string;
  isLocal: boolean;
  chat(messages: AIMessage[], opts?: ChatOptions): Promise<string>;
  chatDetailed?(messages: AIMessage[], opts?: ChatOptions): Promise<DetailedChatResult>;
}

export class LocalFallbackError extends Error {
  constructor(message = "Server AI unavailable; use local tools") {
    super(message);
    this.name = "LocalFallbackError";
  }
}
