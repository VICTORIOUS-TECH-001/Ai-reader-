import { useEffect, useState } from "react";
import { Settings as SettingsIcon, Trash2, Download, Database, Cpu } from "lucide-react";
import { useApp } from "@/store/appStore";
import { readAIConfig } from "@/lib/ai/providers";
import { KOKORO_VOICES } from "@/lib/tts/types";
import { db } from "@/lib/db/schema";
import { neonEnabled } from "@/lib/db/neonSync";
import { Button, Card, Field } from "@/components/ui";
import type { AIConfig, AIProviderKind } from "@/lib/ai/types";
import type { ReadingTheme } from "@/types";

export function SettingsView() {
  const tts = useApp((s) => s.tts);
  const setTts = useApp((s) => s.setTts);
  const readerTheme = useApp((s) => s.readerTheme);
  const setReaderTheme = useApp((s) => s.setReaderTheme);
  const aiOverride = useApp((s) => s.aiOverride);
  const setAiOverride = useApp((s) => s.setAiOverride);

  const env = readAIConfig();
  const [cfg, setCfg] = useState<AIConfig>(aiOverride ?? env);
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);

  useEffect(() => {
    if (navigator.storage?.estimate) {
      navigator.storage.estimate().then((e) => setUsage({ usage: e.usage ?? 0, quota: e.quota ?? 0 }));
    }
  }, []);

  function saveAI() {
    setAiOverride(cfg.provider === "none" ? null : cfg);
    alert("AI configuration saved for this browser. (In production, keep provider secrets on a server.)");
  }

  async function clearAudioCache() {
    if (!confirm("Delete all generated audiobook audio? Documents and notes are kept.")) return;
    const all = await db.binaries.toArray();
    for (const b of all) {
      if (b.key.startsWith("audio:") || b.key.startsWith("audiobook:")) await db.binaries.delete(b.key);
    }
    alert("Audio cache cleared.");
  }

  async function exportLibrary() {
    const [docs, cards] = await Promise.all([db.documents.toArray(), db.flashcards.toArray()]);
    const payload = JSON.stringify({ exportedAt: Date.now(), documents: docs, flashcards: cards }, null, 2);
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "fire-counsel-library.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col h-full">
      <header className="px-6 py-4 border-b border-counsel-line">
        <h1 className="text-lg font-semibold flex items-center gap-2"><SettingsIcon size={18} /> Settings</h1>
        <p className="text-xs text-counsel-muted">All settings are stored locally in this browser.</p>
      </header>

      <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-5xl">
        <Card>
          <h2 className="font-semibold mb-3 flex items-center gap-2"><Cpu size={16} /> Appearance</h2>
          <Field label="Reader theme">
            <select className="input" value={readerTheme} onChange={(e) => setReaderTheme(e.target.value as ReadingTheme)}>
              <option value="dark">Dark (AI)</option>
              <option value="light">Light</option>
              <option value="sepia">Sepia</option>
              <option value="contrast">High contrast</option>
            </select>
          </Field>
        </Card>

        <Card>
          <h2 className="font-semibold mb-3 flex items-center gap-2">Narration engine</h2>
          <Field label="Provider">
            <select className="input" value={tts.provider} onChange={(e) => setTts({ provider: e.target.value as "kokoro" | "speech-synthesis" })}>
              <option value="kokoro">Kokoro (local WASM/WebGPU)</option>
              <option value="speech-synthesis">Device SpeechSynthesis (fallback)</option>
            </select>
          </Field>
          <div className="mt-3">
            <Field label="Voice">
              <select className="input" value={tts.voiceId} onChange={(e) => setTts({ voiceId: e.target.value })}>
                {KOKORO_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>{v.label}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="mt-3">
            <Field label={`Speed: ${tts.speed}x`}>
              <input type="range" min={0.5} max={2} step={0.25} value={tts.speed} className="w-full accent-counsel-ember" onChange={(e) => setTts({ speed: Number(e.target.value) })} />
            </Field>
          </div>
          <p className="text-xs text-counsel-muted mt-2">
            Kokoro is downloaded in-browser from a CDN on first use; no per-character cost and no server required.
          </p>
        </Card>

        <Card className="lg:col-span-2">
          <h2 className="font-semibold mb-3 flex items-center gap-2">AI provider</h2>
          <p className="text-xs text-counsel-muted mb-3">
            Detected from build env: <span className="chip">{env.provider}</span>. Override below for this browser only.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Provider">
              <select className="input" value={cfg.provider} onChange={(e) => setCfg({ ...cfg, provider: e.target.value as AIProviderKind })}>
                <option value="none">Disabled</option>
                <option value="openai-compatible">OpenAI-compatible</option>
                <option value="ollama">Ollama (local)</option>
                <option value="glm">GLM (Zhipu)</option>
              </select>
            </Field>
            <Field label="Model">
              <input className="input" value={cfg.model ?? ""} onChange={(e) => setCfg({ ...cfg, model: e.target.value })} placeholder="gpt-4o-mini / llama3" />
            </Field>
            <Field label="Base URL">
              <input className="input" value={cfg.baseUrl ?? ""} onChange={(e) => setCfg({ ...cfg, baseUrl: e.target.value })} placeholder="https://…/v1" />
            </Field>
            <Field label="API key (stored locally only)">
              <input type="password" className="input" value={cfg.apiKey ?? ""} onChange={(e) => setCfg({ ...cfg, apiKey: e.target.value })} placeholder="sk-…" />
            </Field>
          </div>
          <Button variant="primary" className="mt-3" onClick={saveAI}>Save AI config</Button>
        </Card>

        <Card>
          <h2 className="font-semibold mb-3 flex items-center gap-2"><Database size={16} /> Local storage</h2>
          <p className="text-sm text-counsel-ash">
            {usage
              ? `Using ${(usage.usage / 1024 / 1024).toFixed(1)} MB of ${(usage.quota / 1024 / 1024 / 1024).toFixed(1)} GB available.`
              : "Estimating…"}
          </p>
          <p className="text-xs text-counsel-muted mt-1">PDFs, chat history, notes and generated audio live in IndexedDB on this device.</p>
          <div className="flex flex-wrap gap-2 mt-3">
            <Button variant="ghost" onClick={exportLibrary}><Download size={15} /> Export library</Button>
            <Button variant="ghost" onClick={clearAudioCache}><Trash2 size={15} /> Clear audio cache</Button>
          </div>
        </Card>

        <Card>
          <h2 className="font-semibold mb-3">Cloud sync (Neon)</h2>
          <p className="text-sm text-counsel-ash">
            Status: {neonEnabled ? <span className="chip border-counsel-good/40 text-counsel-good">configured</span> : <span className="chip">not configured</span>}
          </p>
          <p className="text-xs text-counsel-muted mt-1">
            Neon mirrors lightweight document metadata only. PDF binaries and chat history remain local. Set
            VITE_NEON_DATABASE_URL to enable; in production proxy it through a server that holds the secret.
          </p>
        </Card>
      </div>
    </div>
  );
}
