import type { AIConfig, AIProvider, AIMessage, ChatOptions } from "./types";

// Reads provider configuration from build-time env (never from user input).
export function readAIConfig(): AIConfig {
  const provider = (import.meta.env.VITE_AI_PROVIDER as AIConfig["provider"]) || "none";
  return {
    provider,
    baseUrl:
      provider === "ollama"
        ? import.meta.env.VITE_OLLAMA_BASE_URL || "http://localhost:11434"
        : provider === "glm"
          ? import.meta.env.VITE_GLM_BASE_URL || "https://open.bigmodel.cn/api/paas/v4"
          : import.meta.env.VITE_AI_BASE_URL || "https://api.openai.com/v1",
    apiKey:
      provider === "glm"
        ? import.meta.env.VITE_GLM_API_KEY || ""
        : import.meta.env.VITE_AI_API_KEY || "",
    model: import.meta.env.VITE_AI_MODEL || "gpt-4o-mini",
  };
}

/** Parse a streaming Server-Sent-Events body and invoke onToken per delta. */
async function readSSE(
  body: ReadableStream<Uint8Array>,
  onToken?: (delta: string) => void,
): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice(5).trim();
      if (data === "[DONE]") continue;
      try {
        const json = JSON.parse(data);
        const delta: string | undefined =
          json.choices?.[0]?.delta?.content ?? json.choices?.[0]?.text;
        if (delta) {
          full += delta;
          onToken?.(delta);
        }
      } catch {
        /* ignore keep-alive / partial frames */
      }
    }
  }
  return full;
}

/** Parse Ollama's newline-delimited JSON streaming body. */
async function readNDJSON(
  body: ReadableStream<Uint8Array>,
  onToken?: (delta: string) => void,
): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const json = JSON.parse(trimmed);
        const delta: string | undefined = json.message?.content;
        if (delta) {
          full += delta;
          onToken?.(delta);
        }
      } catch {
        /* ignore */
      }
    }
  }
  return full;
}

// --- Provider implementations --------------------------------------------

class OpenAICompatibleProvider implements AIProvider {
  id: AIProvider["id"];
  label: string;
  isLocal = false;
  constructor(
    private cfg: AIConfig,
    id: AIProvider["id"],
  ) {
    this.id = id;
    this.label = id === "glm" ? "GLM (Zhipu)" : "OpenAI-compatible";
  }
  async chat(messages: AIMessage[], opts?: ChatOptions): Promise<string> {
    const base = (this.cfg.baseUrl || "https://api.openai.com/v1").replace(/\/$/, "");
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      signal: opts?.signal,
      headers: {
        "Content-Type": "application/json",
        ...(this.cfg.apiKey ? { Authorization: `Bearer ${this.cfg.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: this.cfg.model,
        messages,
        stream: true,
        temperature: 0.3,
      }),
    });
    if (!res.ok || !res.body) {
      throw new Error(`AI request failed: ${res.status} ${res.statusText}`);
    }
    return readSSE(res.body, opts?.onToken);
  }
}

class OllamaProvider implements AIProvider {
  id = "ollama" as const;
  label = "Ollama (local)";
  isLocal = true;
  constructor(private cfg: AIConfig) {}
  async chat(messages: AIMessage[], opts?: ChatOptions): Promise<string> {
    const base = (this.cfg.baseUrl || "http://localhost:11434").replace(/\/$/, "");
    const res = await fetch(`${base}/api/chat`, {
      method: "POST",
      signal: opts?.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: this.cfg.model || "llama3", messages, stream: true }),
    });
    if (!res.ok || !res.body) {
      throw new Error(`Ollama request failed: ${res.status} ${res.statusText}`);
    }
    return readNDJSON(res.body, opts?.onToken);
  }
}

class DisabledProvider implements AIProvider {
  id = "none" as const;
  label = "Disabled";
  isLocal = true;
  disabled = true;
  async chat(): Promise<string> {
    throw new Error("No AI provider configured. Set VITE_AI_PROVIDER to enable AI features.");
  }
}

export function createProvider(cfg: AIConfig): AIProvider {
  switch (cfg.provider) {
    case "openai-compatible":
      return new OpenAICompatibleProvider(cfg, "openai-compatible");
    case "glm":
      return new OpenAICompatibleProvider(cfg, "glm");
    case "ollama":
      return new OllamaProvider(cfg);
    case "none":
    default:
      return new DisabledProvider();
  }
}
