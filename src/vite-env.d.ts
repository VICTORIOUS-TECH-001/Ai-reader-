/// <reference types="vite/client" />

declare module "*?url" {
  const src: string;
  export default src;
}

interface ImportMetaEnv {
  readonly VITE_NEON_DATABASE_URL?: string;
  readonly VITE_AI_PROVIDER?: string;
  readonly VITE_AI_BASE_URL?: string;
  readonly VITE_AI_API_KEY?: string;
  readonly VITE_AI_MODEL?: string;
  readonly VITE_OLLAMA_BASE_URL?: string;
  readonly VITE_GLM_BASE_URL?: string;
  readonly VITE_GLM_API_KEY?: string;
  readonly VITE_KOKORO_MODEL?: string;
  readonly VITE_KOKORO_REMOTE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
