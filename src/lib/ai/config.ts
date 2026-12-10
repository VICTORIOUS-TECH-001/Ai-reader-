import type { AIConfig } from "./types";
import type { UserPreferences } from "@/types";

export function configFromPreferences(preferences: UserPreferences): AIConfig {
  return {
    mode: preferences.aiMode ?? "server",
    endpoint: (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, ""),
    ollamaBaseUrl: import.meta.env.VITE_OLLAMA_BASE_URL || "http://127.0.0.1:11434",
    model: import.meta.env.VITE_OLLAMA_MODEL || "llama3",
    documentOnly: preferences.strictDocumentOnly,
    label:
      preferences.aiMode === "ollama"
        ? "Ollama (local)"
        : preferences.aiMode === "local"
          ? "Local extractive tools"
          : "Server AI",
  };
}
