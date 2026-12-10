import type { AIConfig, AIProvider } from "./types";
import { LocalAIProvider, OllamaProvider, ServerAIProvider } from "./serverProvider";

export function readAIConfig(): AIConfig {
  const mode = (import.meta.env.VITE_AI_MODE as AIConfig["mode"] | undefined) ?? "server";
  const endpoint = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "");
  return {
    mode: mode === "ollama" || mode === "local" ? mode : "server",
    endpoint,
    ollamaBaseUrl: import.meta.env.VITE_OLLAMA_BASE_URL || "http://127.0.0.1:11434",
    model: import.meta.env.VITE_OLLAMA_MODEL || "llama3",
    documentOnly: true,
    label:
      mode === "ollama"
        ? "Ollama (local)"
        : mode === "local"
          ? "Local extractive tools"
          : "Server AI (GLM / OpenAI-compatible)",
  };
}

export function createProvider(cfg: AIConfig): AIProvider {
  switch (cfg.mode) {
    case "server":
      return new ServerAIProvider(cfg);
    case "ollama":
      return new OllamaProvider(cfg);
    case "local":
    default:
      return new LocalAIProvider();
  }
}
