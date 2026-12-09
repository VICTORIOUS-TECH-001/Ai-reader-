import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// Fire Counsel Reader — Vite config.
// Local-first build: heavy inference (Kokoro) runs in the browser via WASM/WebGPU,
// so the only server-side piece is an OPTIONAL Neon sync adapter (env-gated).
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  worker: {
    format: "es",
  },
  build: {
    target: "es2021",
    chunkSizeWarningLimit: 4000,
  },
  server: {
    port: 5173,
    host: "0.0.0.0",
    // Unconditionally allow proxied preview hosts (e2b live preview).
    allowedHosts: true,
  },
});
