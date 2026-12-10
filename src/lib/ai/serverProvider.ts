import {
  LocalFallbackError,
  type AIConfig,
  type AIMessage,
  type AIProvider,
  type ChatOptions,
} from "./types";

interface ServerChatResponse {
  answer?: string;
  error?: string;
  localFallback?: boolean;
  provider?: string;
}

export class ServerAIProvider implements AIProvider {
  id = "server" as const;
  mode = "server" as const;
  isLocal = false;
  label: string;

  constructor(private cfg: AIConfig) {
    this.label = cfg.label || "Server AI";
  }

  async chat(messages: AIMessage[], opts?: ChatOptions): Promise<string> {
    const response = await fetch(`${this.cfg.endpoint}/ai/chat`, {
      method: "POST",
      credentials: "include",
      signal: opts?.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages,
        context: opts?.context,
        documentOnly: opts?.documentOnly ?? this.cfg.documentOnly,
        task: opts?.task,
      }),
    });
    const data = (await response.json().catch(() => ({}))) as ServerChatResponse;
    if (response.status === 501 || data.localFallback) {
      throw new LocalFallbackError(data.error);
    }
    if (!response.ok || !data.answer) {
      throw new Error(data.error || `AI request failed (${response.status})`);
    }
    opts?.onToken?.(data.answer);
    return data.answer;
  }
}

export class OllamaProvider implements AIProvider {
  id = "ollama" as const;
  mode = "ollama" as const;
  isLocal = true;
  label = "Ollama (local)";

  constructor(private cfg: AIConfig) {}

  async chat(messages: AIMessage[], opts?: ChatOptions): Promise<string> {
    const base = (this.cfg.ollamaBaseUrl || "http://127.0.0.1:11434").replace(/\/$/, "");
    const response = await fetch(`${base}/api/chat`, {
      method: "POST",
      signal: opts?.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.cfg.model || "llama3",
        messages,
        stream: false,
      }),
    });
    if (!response.ok) throw new LocalFallbackError(`Ollama returned ${response.status}`);
    const data = (await response.json()) as { message?: { content?: string } };
    const answer = data.message?.content ?? "";
    opts?.onToken?.(answer);
    return answer;
  }
}

export class LocalAIProvider implements AIProvider {
  id = "local" as const;
  mode = "local" as const;
  isLocal = true;
  label = "Local extractive tools";

  async chat(): Promise<string> {
    throw new LocalFallbackError("Local mode uses deterministic study tools");
  }
}
