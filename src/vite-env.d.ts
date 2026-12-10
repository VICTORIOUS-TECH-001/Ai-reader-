/// <reference types="vite/client" />
/// <reference types="@testing-library/jest-dom/vitest" />

declare module "*?url" {
  const src: string;
  export default src;
}

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_AI_MODE?: "local" | "server" | "ollama" | "rag";
  readonly VITE_TTS_MODE?: "server" | "browser";
  readonly VITE_OLLAMA_BASE_URL?: string;
  readonly VITE_OLLAMA_MODEL?: string;
  readonly VITE_DICTIONARY_API?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
