import type { AIConfig } from "./types";
import type { UserPreferences } from "@/types";

export function configFromPreferences(preferences: UserPreferences, documentId?: string): AIConfig {
  const mode = preferences.aiMode ?? "rag";
  return {
    mode,
    endpoint: (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, ""),
    ollamaBaseUrl: import.meta.env.VITE_OLLAMA_BASE_URL || "http://127.0.0.1:11434",
    model: import.meta.env.VITE_OLLAMA_MODEL || "llama3",
    documentId,
    documentOnly: preferences.strictDocumentOnly,
    label:
      mode === "rag"
        ? "Neon RAG"
        : mode === "ollama"
          ? "Ollama (local)"
          : mode === "local"
            ? "Local extractive tools"
            : "Legacy server AI",
  };
}
