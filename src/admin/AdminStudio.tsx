import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  DEFAULT_RAG_SETTINGS,
  PROVIDER_DEFAULTS,
  RAG_EMBEDDING_PROVIDERS,
  RAG_PROVIDER_NAMES,
} from "@/lib/rag/settings";
import type { RagProviderName, RagProviderPublicConfig, RagSettings } from "@/lib/rag/types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "");

const PROVIDER_LABELS: Record<RagProviderName, string> = {
  "openai-compatible": "OpenAI-compatible",
  anthropic: "Anthropic",
  gemini: "Gemini",
};

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "settings", label: "Prompt & models" },
  { id: "providers", label: "Provider keys" },
  { id: "corpus", label: "Shared corpus" },
  { id: "data", label: "Site data" },
  { id: "audit", label: "Audit log" },
] as const;

type TabId = (typeof TABS)[number]["id"];

interface Overview {
  counts: Record<string, number>;
  vectorEnabled: boolean;
  configKeySource: string;
  settings: RagSettings;
  providersConfigured: RagProviderName[];
  adminStudio: string;
}

interface DataResponse {
  documents: Array<Record<string, unknown>>;
  notes: Array<Record<string, unknown>>;
  progress: Array<Record<string, unknown>>;
  conversations: Array<Record<string, unknown>>;
  ragDocuments: Array<Record<string, unknown>>;
  queries: Array<Record<string, unknown>>;
}

interface AuditEntry {
  id: string;
  actor: string;
  action: string;
  details: unknown;
  created_at: string;
}

interface ProviderDraft {
  apiKey: string;
  baseUrl: string;
  chatModel: string;
  embeddingModel: string;
}

class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-Admin-Request": "1",
      ...(init.headers ?? {}),
    },
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new ApiError(
      typeof data.error === "string" ? data.error : `Request failed (${response.status})`,
      response.status,
    );
  }
  return data as T;
}

function emptyDrafts(): Record<RagProviderName, ProviderDraft> {
  return {
    "openai-compatible": {
      apiKey: "",
      baseUrl: PROVIDER_DEFAULTS["openai-compatible"].baseUrl,
      chatModel: PROVIDER_DEFAULTS["openai-compatible"].chatModel,
      embeddingModel: PROVIDER_DEFAULTS["openai-compatible"].embeddingModel,
    },
    anthropic: {
      apiKey: "",
      baseUrl: PROVIDER_DEFAULTS.anthropic.baseUrl,
      chatModel: PROVIDER_DEFAULTS.anthropic.chatModel,
      embeddingModel: "",
    },
    gemini: {
      apiKey: "",
      baseUrl: PROVIDER_DEFAULTS.gemini.baseUrl,
      chatModel: PROVIDER_DEFAULTS.gemini.chatModel,
      embeddingModel: PROVIDER_DEFAULTS.gemini.embeddingModel,
    },
  };
}

function buildDrafts(providers: RagProviderPublicConfig[]): Record<RagProviderName, ProviderDraft> {
  const drafts = emptyDrafts();
  for (const provider of providers) {
    drafts[provider.provider] = {
      apiKey: "",
      baseUrl: provider.baseUrl ?? PROVIDER_DEFAULTS[provider.provider].baseUrl,
      chatModel: provider.chatModel ?? PROVIDER_DEFAULTS[provider.provider].chatModel,
      embeddingModel: provider.embeddingModel ?? PROVIDER_DEFAULTS[provider.provider].embeddingModel,
    };
  }
  return drafts;
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value).slice(0, 120);
  return String(value).slice(0, 120);
}

function DataTable({
  title,
  rows,
  table,
  idField,
  columns,
  busy,
  onDelete,
}: {
  title: string;
  rows: Array<Record<string, unknown>>;
  table: string;
  idField: string;
  columns: string[];
  busy: boolean;
  onDelete: (table: string, ownerId: string, id: string) => void;
}) {
  return (
    <div className="admin-card">
      <h3>{title} <span className="admin-muted">({rows.length})</span></h3>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}<th>Action</th></tr></thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={columns.length + 1} className="admin-muted">No rows.</td></tr>
            ) : rows.map((row, index) => {
              const ownerId = String(row.owner_id ?? "");
              const id = String(row[idField] ?? "");
              return (
                <tr key={`${table}-${id}-${index}`}>
                  {columns.map((column) => <td key={column} title={formatCell(row[column])}>{formatCell(row[column])}</td>)}
                  <td>
                    <button
                      className="admin-btn danger"
                      disabled={busy || !ownerId || !id}
                      onClick={() => onDelete(table, ownerId, id)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminStudio() {
  const [authenticated, setAuthenticated] = useState(false);
  const [token, setToken] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<TabId>("overview");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [settings, setSettings] = useState<RagSettings>(DEFAULT_RAG_SETTINGS);
  const [providers, setProviders] = useState<RagProviderPublicConfig[]>([]);
  const [drafts, setDrafts] = useState<Record<RagProviderName, ProviderDraft>>(emptyDrafts);
  const [data, setData] = useState<DataResponse | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [corpusTitle, setCorpusTitle] = useState("");
  const [corpusText, setCorpusText] = useState("");
  const [purgeOwner, setPurgeOwner] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [overviewRes, settingsRes, providersRes, dataRes, auditRes] = await Promise.all([
      api<Overview>("/admin/overview"),
      api<{ settings: RagSettings }>("/admin/settings"),
      api<{ providers: RagProviderPublicConfig[] }>("/admin/providers"),
      api<DataResponse>("/admin/data"),
      api<{ entries: AuditEntry[] }>("/admin/audit"),
    ]);
    setOverview(overviewRes);
    setSettings(settingsRes.settings);
    setProviders(providersRes.providers);
    setDrafts(buildDrafts(providersRes.providers));
    setData(dataRes);
    setAudit(auditRes.entries);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        await loadAll();
        setAuthenticated(true);
      } catch (cause) {
        if (!(cause instanceof ApiError && cause.status === 401)) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      }
    })();
  }, [loadAll]);

  const runAction = useCallback(async (fn: () => Promise<void>, success: string) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await fn();
      setMessage(success);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        setAuthenticated(false);
        setError("Admin session expired. Unlock the studio again.");
      } else {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    } finally {
      setBusy(false);
    }
  }, []);

  async function login(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setLoginError(null);
    try {
      await api("/admin/session", { method: "POST", body: JSON.stringify({ token }) });
      setToken("");
      await loadAll();
      setAuthenticated(true);
    } catch (cause) {
      setLoginError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await runAction(async () => {
      await api("/admin/session", { method: "DELETE" });
      setAuthenticated(false);
      setOverview(null);
    }, "Signed out.");
  }

  function patchSettings(patch: Partial<RagSettings>) {
    setSettings((current) => ({ ...current, ...patch }));
  }

  function patchDraft(provider: RagProviderName, patch: Partial<ProviderDraft>) {
    setDrafts((current) => ({ ...current, [provider]: { ...current[provider], ...patch } }));
  }

  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    await runAction(async () => {
      const result = await api<{ settings: RagSettings }>("/admin/settings", {
        method: "PUT",
        body: JSON.stringify(settings),
      });
      setSettings(result.settings);
      await loadAll();
    }, "System prompt and model settings saved.");
  }

  async function saveProvider(provider: RagProviderName) {
    await runAction(async () => {
      await api(`/admin/providers/${provider}`, {
        method: "PUT",
        body: JSON.stringify(drafts[provider]),
      });
      await loadAll();
    }, `${PROVIDER_LABELS[provider]} configuration saved.`);
  }

  async function deleteProvider(provider: RagProviderName) {
    if (!window.confirm(`Remove the stored ${PROVIDER_LABELS[provider]} API key?`)) return;
    await runAction(async () => {
      await api(`/admin/providers/${provider}`, { method: "DELETE" });
      await loadAll();
    }, `${PROVIDER_LABELS[provider]} key removed.`);
  }

  async function publishCorpus(event: FormEvent) {
    event.preventDefault();
    await runAction(async () => {
      await api("/admin/corpus", {
        method: "POST",
        body: JSON.stringify({ title: corpusTitle, text: corpusText, format: "text" }),
      });
      setCorpusTitle("");
      setCorpusText("");
      await loadAll();
    }, "Shared corpus published and indexed.");
  }

  async function deleteRow(table: string, ownerId: string, id: string) {
    if (!window.confirm(`Delete ${table} row ${id} for ${ownerId}?`)) return;
    await runAction(async () => {
      await api("/admin/data/delete", {
        method: "POST",
        body: JSON.stringify({ table, ownerId, id }),
      });
      await loadAll();
    }, "Row deleted.");
  }

  async function purge(event: FormEvent) {
    event.preventDefault();
    if (!window.confirm(`Purge ALL Neon data for owner "${purgeOwner}"? This cannot be undone.`)) return;
    await runAction(async () => {
      await api("/admin/data/purge", {
        method: "POST",
        body: JSON.stringify({ ownerId: purgeOwner }),
      });
      setPurgeOwner("");
      await loadAll();
    }, "Owner data purged from Neon.");
  }

  if (!authenticated) {
    return (
      <div className="admin-root admin-login">
        <form className="admin-login-card" onSubmit={(event) => void login(event)}>
          <div className="admin-brand">
            <img src="/brand/fire-counsel-logo.png" alt="Fire Counsel" />
            <div><strong>Fire Counsel AI Reader</strong><span>Admin Studio · separate HTML entry</span></div>
          </div>
          <h2 style={{ margin: "0 0 8px", fontSize: "1.15rem" }}>Unlock administration</h2>
          <p className="admin-muted">Enter the server <code>ADMIN_TOKEN</code>. It is exchanged for an HttpOnly, HMAC-signed cookie scoped to <code>/api/admin</code>; the token is not saved in browser storage.</p>
          <label className="admin-label">
            <span>Admin token</span>
            <input
              className="admin-input"
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              autoComplete="off"
              required
            />
          </label>
          {loginError && <div className="admin-banner error" style={{ marginBottom: 12 }}>{loginError}</div>}
          <button className="admin-btn primary" type="submit" disabled={busy || !token.trim()} style={{ width: "100%" }}>
            {busy ? "Unlocking…" : "Unlock studio"}
          </button>
          <p className="admin-muted" style={{ marginTop: 14, marginBottom: 0 }}>
            Provider API keys entered here are encrypted with AES-GCM in Neon and never returned to the browser. Set a separate <code>RAG_CONFIG_KEY</code> secret before production.
          </p>
        </form>
      </div>
    );
  }

  const counts = overview?.counts ?? {};
  const countCards = [
    ["Documents", counts.documents],
    ["Notes", counts.notes],
    ["Progress", counts.progress],
    ["Conversations", counts.conversations],
    ["RAG documents", counts.rag_documents],
    ["RAG chunks", counts.rag_chunks],
    ["RAG queries", counts.rag_queries],
    ["Provider keys", counts.provider_keys],
  ] as const;

  return (
    <div className="admin-root">
      <div className="admin-shell">
        <header className="admin-header">
          <div className="admin-brand" style={{ margin: 0 }}>
            <img src="/brand/fire-counsel-logo.png" alt="Fire Counsel" />
            <div>
              <h1>Fire Counsel AI Reader · Admin Studio</h1>
              <p>Neon RAG, external provider keys, site data and the inner system prompt.</p>
            </div>
          </div>
          <div className="admin-header-actions">
            <span className="admin-badge good">ADMIN_TOKEN session</span>
            <button className="admin-btn ghost" onClick={() => void logout()} disabled={busy}>Sign out</button>
          </div>
        </header>

        <nav className="admin-tabs" aria-label="Admin sections">
          {TABS.map((item) => (
            <button
              key={item.id}
              className={`admin-tab ${tab === item.id ? "active" : ""}`}
              onClick={() => setTab(item.id)}
              aria-current={tab === item.id ? "page" : undefined}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {(message || error) && (
          <div className={`admin-banner ${error ? "error" : "success"}`} style={{ marginTop: 16 }}>
            {error ?? message}
          </div>
        )}

        <main className="admin-main">
          {tab === "overview" && (
            <section className="admin-section">
              <div className="admin-grid">
                {countCards.map(([label, value]) => (
                  <div className="admin-card" key={label}>
                    <div className="admin-muted">{label}</div>
                    <div style={{ fontSize: "1.7rem", fontWeight: 700, marginTop: 6 }}>{Number(value ?? 0).toLocaleString()}</div>
                  </div>
                ))}
              </div>
              <div className="admin-grid-2">
                <div className="admin-card">
                  <h2>Runtime</h2>
                  <div className="admin-kv"><span>pgvector extension</span><strong>{overview?.vectorEnabled ? "enabled" : "missing"}</strong></div>
                  <div className="admin-kv"><span>Config encryption key</span><strong>{overview?.configKeySource === "configured" ? "RAG_CONFIG_KEY" : "ADMIN_TOKEN fallback"}</strong></div>
                  <div className="admin-kv"><span>Chat provider</span><strong>{overview?.settings.chatProvider ?? "—"}</strong></div>
                  <div className="admin-kv"><span>Embedding provider</span><strong>{overview?.settings.embeddingProvider ?? "—"}</strong></div>
                  <div className="admin-kv"><span>Configured keys</span><strong>{overview?.providersConfigured.join(", ") || "none"}</strong></div>
                  {overview?.configKeySource !== "configured" && (
                    <div className="admin-banner warn" style={{ marginTop: 12 }}>
                      Set a separate <code>RAG_CONFIG_KEY</code> Worker secret. Otherwise rotating <code>ADMIN_TOKEN</code> makes stored provider keys unreadable.
                    </div>
                  )}
                </div>
                <div className="admin-card">
                  <h2>Data boundary</h2>
                  <p>Neon stores owner-scoped metadata, RAG chunk text, embeddings, citations, encrypted provider keys, admin settings, and audit/query metadata. Original file bytes, full chat history, annotations and generated audio remain in browser IndexedDB.</p>
                  <p>Private RAG chunks are scoped by <code>owner_id</code>. Shared corpus chunks are visible to every authenticated reader. The Admin Studio can delete rows or purge an owner entirely.</p>
                  <p>Reader entry: <code>/</code> · Admin entry: <code>/admin.html</code></p>
                </div>
              </div>
            </section>
          )}

          {tab === "settings" && (
            <form className="admin-section" onSubmit={(event) => void saveSettings(event)}>
              <div className="admin-card">
                <h2>Inner system prompt</h2>
                <p>This prompt is prepended to every RAG answer and generation. Strict document-only instructions and <code>[sN]</code> citation rules are appended by the Worker.</p>
                <label className="admin-label">
                  <span>System prompt</span>
                  <textarea
                    className="admin-textarea"
                    rows={7}
                    value={settings.systemPrompt}
                    onChange={(event) => patchSettings({ systemPrompt: event.target.value })}
                  />
                </label>
              </div>
              <div className="admin-grid-2">
                <div className="admin-card">
                  <h2>Providers & models</h2>
                  <label className="admin-label">
                    <span>Chat provider</span>
                    <select className="admin-select" value={settings.chatProvider} onChange={(event) => patchSettings({ chatProvider: event.target.value as RagSettings["chatProvider"] })}>
                      {RAG_PROVIDER_NAMES.map((provider) => <option key={provider} value={provider}>{PROVIDER_LABELS[provider]}</option>)}
                    </select>
                  </label>
                  <label className="admin-label">
                    <span>Embedding provider</span>
                    <select className="admin-select" value={settings.embeddingProvider} onChange={(event) => patchSettings({ embeddingProvider: event.target.value as RagSettings["embeddingProvider"] })}>
                      {RAG_EMBEDDING_PROVIDERS.map((provider) => <option key={provider} value={provider}>{PROVIDER_LABELS[provider]}</option>)}
                    </select>
                  </label>
                  <p className="admin-muted">Anthropic does not expose an embeddings API; choose OpenAI-compatible or Gemini for indexing.</p>
                </div>
                <div className="admin-card">
                  <h2>Generation</h2>
                  <label className="admin-label"><span>Default chat model</span><input className="admin-input" value={settings.chatModel} onChange={(event) => patchSettings({ chatModel: event.target.value })} /></label>
                  <label className="admin-label"><span>Default embedding model</span><input className="admin-input" value={settings.embeddingModel} onChange={(event) => patchSettings({ embeddingModel: event.target.value })} /></label>
                  <div className="admin-provider-grid">
                    <label className="admin-label"><span>Temperature</span><input className="admin-input" type="number" min="0" max="1" step="0.05" value={settings.temperature} onChange={(event) => patchSettings({ temperature: Number(event.target.value) })} /></label>
                    <label className="admin-label"><span>Top-K</span><input className="admin-input" type="number" min="1" max="12" step="1" value={settings.topK} onChange={(event) => patchSettings({ topK: Number(event.target.value) })} /></label>
                    <label className="admin-label"><span>Max context chars</span><input className="admin-input" type="number" min="2000" max="24000" step="500" value={settings.maxContextChars} onChange={(event) => patchSettings({ maxContextChars: Number(event.target.value) })} /></label>
                  </div>
                </div>
              </div>
              <div className="admin-actions"><button className="admin-btn primary" type="submit" disabled={busy}>Save settings</button></div>
            </form>
          )}

          {tab === "providers" && (
            <section className="admin-section">
              <div className="admin-card">
                <h2>External AI provider keys</h2>
                <p>Keys are encrypted with AES-GCM before insertion into Neon and are never returned to this page. Leave the key field blank to keep the stored key while changing URLs or models.</p>
              </div>
              <div className="admin-grid-3">
                {RAG_PROVIDER_NAMES.map((provider) => {
                  const config = providers.find((item) => item.provider === provider);
                  const draft = drafts[provider];
                  return (
                    <div className="admin-provider" key={provider}>
                      <div className="admin-provider-head">
                        <h3>{PROVIDER_LABELS[provider]}</h3>
                        <span className={`admin-badge ${config?.hasKey ? "good" : "warn"}`}>{config?.hasKey ? `key ${config.keyHint ?? "saved"}` : "no key"}</span>
                      </div>
                      <div className="admin-provider-grid">
                        <label className="admin-label"><span>API key</span><input className="admin-input" type="password" autoComplete="off" placeholder={config?.hasKey ? "leave blank to keep" : "paste key"} value={draft.apiKey} onChange={(event) => patchDraft(provider, { apiKey: event.target.value })} /></label>
                        <label className="admin-label"><span>Base URL</span><input className="admin-input" value={draft.baseUrl} onChange={(event) => patchDraft(provider, { baseUrl: event.target.value })} /></label>
                        <label className="admin-label"><span>Chat model</span><input className="admin-input" value={draft.chatModel} onChange={(event) => patchDraft(provider, { chatModel: event.target.value })} /></label>
                        <label className="admin-label"><span>Embedding model</span><input className="admin-input" disabled={provider === "anthropic"} value={draft.embeddingModel} onChange={(event) => patchDraft(provider, { embeddingModel: event.target.value })} /></label>
                      </div>
                      <div className="admin-actions" style={{ marginTop: 12 }}>
                        <button className="admin-btn primary" disabled={busy} onClick={() => void saveProvider(provider)}>Save</button>
                        {config?.hasKey && <button className="admin-btn danger" disabled={busy} onClick={() => void deleteProvider(provider)}>Remove key</button>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {tab === "corpus" && (
            <form className="admin-section" onSubmit={(event) => void publishCorpus(event)}>
              <div className="admin-card">
                <h2>Publish a shared corpus</h2>
                <p>Pasted text is chunked, embedded with the configured embedding provider, and stored as <code>visibility = "shared"</code>. Every authenticated reader can retrieve it alongside their own private chunks.</p>
                <label className="admin-label"><span>Title</span><input className="admin-input" value={corpusTitle} onChange={(event) => setCorpusTitle(event.target.value)} required /></label>
                <label className="admin-label"><span>Text</span><textarea className="admin-textarea" rows={12} value={corpusText} onChange={(event) => setCorpusText(event.target.value)} required /></label>
                <div className="admin-actions"><button className="admin-btn primary" type="submit" disabled={busy || !corpusTitle.trim() || !corpusText.trim()}>Chunk, embed & publish</button></div>
              </div>
            </form>
          )}

          {tab === "data" && data && (
            <section className="admin-section">
              <div className="admin-card">
                <h2>Site data controls</h2>
                <p>Recent rows only. Deleting a <code>rag_documents</code> row cascades to its chunks. Purging an owner removes all owner-scoped Neon rows for that ID.</p>
                <form className="admin-actions" onSubmit={(event) => void purge(event)}>
                  <input className="admin-input" style={{ maxWidth: 280 }} placeholder="owner_id to purge" value={purgeOwner} onChange={(event) => setPurgeOwner(event.target.value)} required />
                  <button className="admin-btn danger" type="submit" disabled={busy || !purgeOwner.trim()}>Purge owner</button>
                </form>
              </div>
              <DataTable title="Documents" rows={data.documents} table="documents" idField="id" columns={["owner_id", "id", "title", "format", "updated_at"]} busy={busy} onDelete={deleteRow} />
              <DataTable title="Study notes" rows={data.notes} table="study_notes" idField="id" columns={["owner_id", "id", "document_id", "title", "updated_at"]} busy={busy} onDelete={deleteRow} />
              <DataTable title="Reading progress" rows={data.progress} table="reading_progress" idField="document_id" columns={["owner_id", "document_id", "percentage", "updated_at"]} busy={busy} onDelete={deleteRow} />
              <DataTable title="AI conversations" rows={data.conversations} table="ai_conversations" idField="id" columns={["owner_id", "id", "document_id", "title", "updated_at"]} busy={busy} onDelete={deleteRow} />
              <DataTable title="RAG documents" rows={data.ragDocuments} table="rag_documents" idField="id" columns={["id", "owner_id", "visibility", "source_document_id", "title", "chunk_count", "created_at"]} busy={busy} onDelete={deleteRow} />
              <DataTable title="RAG queries" rows={data.queries} table="rag_query_log" idField="id" columns={["id", "owner_id", "provider", "model", "source_count", "created_at"]} busy={busy} onDelete={deleteRow} />
            </section>
          )}

          {tab === "audit" && (
            <section className="admin-section">
              <div className="admin-card">
                <h2>Admin audit log</h2>
                <p>Provider key values are never logged; only masked hints, provider names and data-control actions appear here.</p>
                <div className="admin-list">
                  {audit.length === 0 ? <div className="admin-muted">No admin actions recorded yet.</div> : audit.map((entry) => (
                    <div className="admin-list-item" key={entry.id}>
                      <strong>{entry.action} · {entry.actor}</strong>
                      <span className="admin-muted">{entry.created_at}</span>
                      <code className="admin-code">{JSON.stringify(entry.details)}</code>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}
        </main>

        <footer className="admin-footer">
          Fire Counsel AI Reader · Admin Studio is a separate Vite HTML entry. It does not register the reader service worker and is excluded from the offline shell cache.
        </footer>
      </div>
    </div>
  );
}
