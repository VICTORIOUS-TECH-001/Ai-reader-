import { useEffect, useState, type ChangeEvent } from "react";
import { Download, FileUp, HardDrive, HeartPulse, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { Badge, Button, Card, ConfirmDialog, Modal, Segmented, Spinner } from "@/components/ui";
import { exportBackup, importBackup } from "@/lib/audio/export";
import {
  checkSyncHealth,
  connectSync,
  disconnectSync,
  pushDocuments,
  pushNotes,
  pushProgressItems,
  pullDocuments,
  pullNotes,
  pullProgress,
  type SyncHealth,
  type SyncedProgressItem,
} from "@/lib/db/neonSync";
import {
  clearAllData,
  getDocument,
  listDocuments,
  listNotes,
  putDocument,
  putNote,
} from "@/lib/db/localStore";
import { FEATURE_STATUS, statusLabel } from "@/lib/readera/features";
import { getTTSProvider } from "@/lib/tts/getProvider";
import { session } from "@/lib/docSession";
import { audioEngine } from "@/lib/tts/engine";
import { useApp } from "@/store/appStore";
import type { StoredDocument, UserPreferences } from "@/types";

export function SettingsView() {
  const preferences = useApp((state) => state.preferences);
  const updatePreferences = useApp((state) => state.updatePreferences);
  const notify = useApp((state) => state.notify);
  const [health, setHealth] = useState<SyncHealth | null>(null);
  const [healthChecked, setHealthChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [includeBinaries, setIncludeBinaries] = useState(false);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const [voices, setVoices] = useState<Array<{ id: string; name: string }>>([]);
  const [confirmClear, setConfirmClear] = useState(false);
  const [licensesOpen, setLicensesOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [syncToken, setSyncToken] = useState("");
  const [syncOwner, setSyncOwner] = useState("local-user");

  useEffect(() => {
    void navigator.storage?.estimate?.().then((estimate) => setStorage({ usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 }));
    void getTTSProvider(preferences.ttsMode).listVoices().then(setVoices);
  }, [preferences.ttsMode]);

  async function checkHealth() {
    setBusy(true);
    const result = await checkSyncHealth();
    setHealth(result);
    setHealthChecked(true);
    setBusy(false);
    notify(result ? "Worker API reachable" : "Worker API not configured at /api", result ? "success" : "info");
  }

  async function connect() {
    if (!syncToken.trim()) return;
    setBusy(true);
    try {
      const result = await connectSync(syncToken, syncOwner);
      if (!result.ok) throw new Error(result.error ?? "Connection failed");
      setSyncToken("");
      setConnectOpen(false);
      const nextHealth = await checkSyncHealth();
      setHealth(nextHealth);
      setHealthChecked(true);
      notify("Sync session connected", "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    const result = await disconnectSync();
    setBusy(false);
    setHealth((current) => current ? { ...current, authenticated: false } : current);
    notify(result.ok ? "Sync session disconnected" : (result.error ?? "Disconnect failed"), result.ok ? "success" : "error");
  }

  async function syncMetadata() {
    setBusy(true);
    try {
      const [documents, notes] = await Promise.all([listDocuments(), listNotes()]);
      const pushed = await pushDocuments(documents);
      const notesResult = await pushNotes(notes);
      const progressItems = documents
        .filter((doc) => doc.progress && (doc.progress.percentage > 0 || doc.progress.page != null))
        .map((doc) => ({
          documentId: doc.id,
          page: doc.progress.page,
          chapter: doc.progress.chapter,
          cfiOrOffset: doc.progress.cfiOrOffset,
          percentage: doc.progress.percentage,
          location: doc.progress.location,
          updatedAt: doc.progress.updatedAt,
        }));
      const progressResult = await pushProgressItems(progressItems);
      if (!pushed.ok || !notesResult.ok || !progressResult.ok) {
        throw new Error(pushed.error ?? notesResult.error ?? progressResult.error ?? "Sync failed");
      }
      notify(
        `Metadata sync complete · ${pushed.pushed ?? 0} documents, ${notesResult.pushed ?? 0} notes, ${progressResult.pushed ?? 0} progress rows`,
        "success",
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusy(false);
    }
  }

  /** Follow the server's keyset cursor until the pages run out. */
  async function pullAllPages<T>(
    pull: (since: number) => Promise<{
      ok: boolean;
      error?: string;
      items: T[];
      nextSince: number;
      hasMore: boolean;
    }>,
  ): Promise<T[]> {
    const collected: T[] = [];
    let since = 0;
    for (let page = 0; page < 500; page += 1) {
      const result = await pull(since);
      if (!result.ok) throw new Error(result.error ?? "Pull failed");
      collected.push(...result.items);
      const nextSince = result.nextSince ?? 0;
      if (!result.hasMore || nextSince <= 0) break;
      if (since !== 0 && nextSince >= since) break; // cursor must strictly advance
      since = nextSince;
    }
    return collected;
  }

  async function pullMetadata() {
    setBusy(true);
    try {
      const documents = await pullAllPages(async (since) => {
        const result = await pullDocuments(since);
        return {
          ok: result.ok,
          error: result.error,
          items: result.documents ?? [],
          nextSince: result.nextSince ?? 0,
          hasMore: result.hasMore ?? false,
        };
      });
      let added = 0;
      for (const raw of documents) {
        if (!raw?.id || !raw?.title || !raw?.format) continue;
        if (await getDocument(raw.id)) continue;
        const doc: StoredDocument = {
          ...raw,
          status: "missing",
          sourceName: raw.sourceName || raw.title,
          mimeType: raw.mimeType || "application/octet-stream",
          progress: raw.progress ?? { percentage: 0, location: {}, updatedAt: Date.now() },
          createdAt: raw.createdAt || Date.now(),
          updatedAt: raw.updatedAt || Date.now(),
          size: raw.size || 0,
          hash: raw.hash || "",
          metadata: raw.metadata ?? {},
          favorites: raw.favorites ?? false,
          toRead: raw.toRead ?? false,
          haveRead: raw.haveRead ?? false,
          authors: raw.authors ?? [],
          series: raw.series ?? "",
          collectionIds: raw.collectionIds ?? [],
        };
        await putDocument(doc);
        added += 1;
      }

      const pulledNotes = await pullAllPages(async (since) => {
        const result = await pullNotes(since);
        return {
          ok: result.ok,
          error: result.error,
          items: result.notes ?? [],
          nextSince: result.nextSince ?? 0,
          hasMore: result.hasMore ?? false,
        };
      });
      const existingNoteIds = new Set((await listNotes()).map((note) => note.id));
      let notesAdded = 0;
      for (const note of pulledNotes) {
        if (!note?.id || !note.title || existingNoteIds.has(note.id)) continue;
        await putNote(note);
        notesAdded += 1;
      }

      const progressRows = await pullAllPages<SyncedProgressItem>(async (since) => {
        const result = await pullProgress(since);
        return {
          ok: result.ok,
          error: result.error,
          items: result.progress ?? [],
          nextSince: result.nextSince ?? 0,
          hasMore: result.hasMore ?? false,
        };
      });
      let progressUpdated = 0;
      for (const row of progressRows) {
        if (!row?.documentId) continue;
        const local = await getDocument(row.documentId);
        if (!local) continue;
        const remoteUpdated = row.updatedAt ?? 0;
        if (remoteUpdated && remoteUpdated <= (local.progress?.updatedAt ?? 0)) continue; // local wins
        await putDocument({
          ...local,
          progress: {
            page: row.page,
            chapter: row.chapter,
            cfiOrOffset: row.cfiOrOffset,
            percentage: row.percentage ?? 0,
            location: row.location ?? {},
            updatedAt: remoteUpdated || Date.now(),
          },
        });
        progressUpdated += 1;
      }

      notify(
        `Pulled ${documents.length} documents (${added} added as placeholders) · ${notesAdded} new notes · ${progressUpdated} progress positions`,
        "success",
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function onBackupFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const result = await importBackup(file);
      notify(`Backup restored · ${result.imported} records · ${result.warnings.length} duplicates kept`, "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  }

  async function clearData() {
    audioEngine.stop();
    session.close();
    await clearAllData();
    setConfirmClear(false);
    notify("Local data cleared. Reloading…", "success");
    setTimeout(() => window.location.reload(), 700);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-counsel-glow">Settings & transparency</p>
        <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Make it yours</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>No account, API key or database URL is stored in browser settings.</p>
      </header>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-4">
          <h2 className="font-semibold">Appearance & reading</h2>
          <div className="space-y-2">
            <span className="label">Theme</span>
            <Segmented
              label="Theme"
              value={preferences.theme}
              onChange={(value) => void updatePreferences({ theme: value, readerTheme: value })}
              options={[
                { value: "dark", label: "Dark" },
                { value: "light", label: "Light" },
                { value: "sepia", label: "Sepia" },
                { value: "contrast", label: "Contrast" },
              ]}
            />
          </div>
          <RangeSetting label="Reader font size" min={14} max={28} step={1} value={preferences.fontSize} suffix="px" onChange={(fontSize) => void updatePreferences({ fontSize })} />
          <RangeSetting label="Line height" min={1.3} max={2.2} step={0.1} value={preferences.lineHeight} suffix="×" onChange={(lineHeight) => void updatePreferences({ lineHeight })} />
          <label className="block space-y-1"><span className="label">Reader font</span><select className="input" value={preferences.fontFamily} onChange={(event) => void updatePreferences({ fontFamily: event.target.value as UserPreferences["fontFamily"] })}><option value="serif">Serif</option><option value="sans">Sans</option><option value="dyslexic">Accessible sans</option></select></label>
          <label className="block space-y-1"><span className="label">Page margins</span><select className="input" value={preferences.margins} onChange={(event) => void updatePreferences({ margins: event.target.value as UserPreferences["margins"] })}><option value="narrow">Narrow</option><option value="normal">Normal</option><option value="wide">Wide</option></select></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={preferences.reduceMotion} onChange={(event) => void updatePreferences({ reduceMotion: event.target.checked })} /> Reduce motion</label>
        </Card>

        <Card className="space-y-4">
          <h2 className="font-semibold">AI & narration</h2>
          <label className="block space-y-1"><span className="label">AI provider</span><select className="input" value={preferences.aiMode} onChange={(event) => void updatePreferences({ aiMode: event.target.value as UserPreferences["aiMode"] })}><option value="rag">Neon RAG · external providers</option><option value="server">Legacy server proxy (env keys)</option><option value="ollama">Ollama on this device</option><option value="local">Local extractive tools only (offline)</option></select></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={preferences.strictDocumentOnly} onChange={(event) => void updatePreferences({ strictDocumentOnly: event.target.checked })} /> Strict document-only mode</label>
          <p className="text-xs" style={{ color: "var(--muted)" }}>Neon RAG uses provider keys entered in the separate Admin Studio; they are encrypted in Neon and never shipped to the browser. Local extractive tools remain available offline.</p>
          <label className="block space-y-1"><span className="label">Narration provider</span><select className="input" value={preferences.ttsMode} onChange={(event) => void updatePreferences({ ttsMode: event.target.value as UserPreferences["ttsMode"] })}><option value="browser">Browser speech · offline</option><option value="server">Self-hosted TTS · Kokoro-ready</option></select></label>
          <label className="block space-y-1"><span className="label">Voice</span><select className="input" value={preferences.ttsVoice} onChange={(event) => void updatePreferences({ ttsVoice: event.target.value })}><option value="">System default</option>{voices.map((voice) => <option key={voice.id} value={voice.id}>{voice.name}</option>)}</select></label>
          <RangeSetting label="Narration speed" min={0.5} max={2} step={0.05} value={preferences.ttsSpeed} suffix="×" onChange={(ttsSpeed) => void updatePreferences({ ttsSpeed })} />
          <RangeSetting label="Default RSVP speed" min={100} max={1000} step={25} value={preferences.defaultWpm} suffix=" WPM" onChange={(defaultWpm) => void updatePreferences({ defaultWpm })} />
          <RangeSetting label="Daily reading goal" min={5} max={180} step={5} value={preferences.dailyGoalMinutes} suffix=" min" onChange={(dailyGoalMinutes) => void updatePreferences({ dailyGoalMinutes })} />
        </Card>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <div className="flex items-center gap-2"><HeartPulse size={18} className="text-counsel-glow" /><h2 className="font-semibold">Optional metadata sync</h2></div>
          <p className="text-xs" style={{ color: "var(--muted)" }}>Neon stores owner-scoped metadata, RAG chunk text/embeddings/citations, encrypted provider keys and admin settings. Original file bytes, audio and full chat history remain local.</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void checkHealth()} disabled={busy}><RefreshCw size={14} /> Check API</Button>
            <Button onClick={() => window.open("/admin.html", "_blank", "noopener,noreferrer")}><ShieldCheck size={14} /> Admin Studio</Button>
            <Button variant="primary" onClick={() => setConnectOpen(true)} disabled={busy}>Connect sync session</Button>
            <Button onClick={() => void syncMetadata()} disabled={busy}>Push metadata</Button>
            <Button onClick={() => void pullMetadata()} disabled={busy}>Pull metadata</Button>
            <Button variant="ghost" onClick={() => void disconnect()} disabled={busy}>Disconnect</Button>
          </div>
          <p className="text-xs" style={{ color: "var(--muted)" }}>Enter the server sync token at runtime. It is exchanged for an HttpOnly, signed session cookie and is never stored in the app bundle, localStorage or chat.</p>
          {busy && <Spinner label="Contacting Worker…" />}
          {healthChecked && (
            <div className="rounded-lg p-3 text-xs" style={{ background: "var(--surface-2)" }}>
              {health ? (
                <div className="grid grid-cols-2 gap-2">
                  <span>Worker</span><Badge tone="good">online</Badge>
                  <span>Sync session</span><Badge tone={health.authenticated ? "good" : "warn"}>{health.authenticated ? "connected" : "not connected"}</Badge>
                  <span>Neon database</span><Badge tone={health.database ? "good" : "warn"}>{health.database ? "configured" : "not configured"}</Badge>
                  <span>Server AI</span><Badge tone={health.ai ? "good" : "warn"}>{health.ai ? health.aiProvider : "not configured"}</Badge>
                  <span>Neon RAG</span><Badge tone={health.rag ? "good" : "warn"}>{health.rag ? "configured" : "not configured"}</Badge>
                  <span>Admin Studio</span><Badge tone={health.admin ? "good" : "warn"}>{health.admin ? "/admin.html" : "ADMIN_TOKEN missing"}</Badge>
                  <span>Config key</span><Badge tone={health.ragConfigKey === "configured" ? "good" : "warn"}>{health.ragConfigKey === "configured" ? "RAG_CONFIG_KEY" : "ADMIN_TOKEN fallback"}</Badge>
                  <span>Self-hosted TTS</span><Badge tone={health.tts ? "good" : "warn"}>{health.tts ? "configured" : "not configured"}</Badge>
                </div>
              ) : <span>Worker API unavailable. Run <code>npm run worker:dev</code> or deploy with <code>npm run worker:deploy</code>.</span>}
            </div>
          )}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={preferences.autoSync} onChange={(event) => void updatePreferences({ autoSync: event.target.checked })} /> Remember sync preference</label>
          <p className="text-xs" style={{ color: "var(--muted)" }}>This checkbox stores a preference; it does not silently upload data.</p>
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center gap-2"><HardDrive size={18} className="text-counsel-glow" /><h2 className="font-semibold">Local data & backup</h2></div>
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            {storage ? `${(storage.usage / 1024 / 1024).toFixed(1)} MB used of ${(storage.quota / 1024 / 1024 / 1024).toFixed(1)} GB available` : "Storage estimate unavailable in this browser"}
          </p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={includeBinaries} onChange={(event) => setIncludeBinaries(event.target.checked)} /> Include original files and cached audio</label>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void exportBackup({ includeBinaries }).then((name) => notify(`${name} exported`, "success"))}><Download size={14} /> Export backup</Button>
            <label className="btn cursor-pointer"><FileUp size={14} /> Import backup<input type="file" accept=".zip,application/zip" className="sr-only" onChange={(event) => void onBackupFile(event)} /></label>
            <Button variant="danger" onClick={() => setConfirmClear(true)}><Trash2 size={14} /> Clear local data</Button>
          </div>
          <p className="text-xs" style={{ color: "var(--muted)" }}>Import keeps existing records by ID and reports skipped duplicates. Binary sources are restored only from backups that include them.</p>
        </Card>
      </section>

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Feature status</h2><Button onClick={() => setLicensesOpen(true)}><ShieldCheck size={14} /> License & dependency notes</Button></div>
        <div className="overflow-x-auto">
          <table className="table-like">
            <thead><tr><th>Feature</th><th>Status</th><th>Notes</th></tr></thead>
            <tbody>
              {FEATURE_STATUS.map((feature) => (
                <tr key={feature.name}>
                  <td>{feature.name}</td>
                  <td><Badge tone={feature.status === "working" ? "good" : feature.status === "later" ? "default" : "ember"}>{statusLabel(feature.status)}</Badge></td>
                  <td style={{ color: "var(--muted)" }}>{feature.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="space-y-2">
        <h2 className="font-semibold">Keyboard shortcuts</h2>
        <div className="grid gap-2 text-sm sm:grid-cols-2" style={{ color: "var(--muted)" }}>
          <span>Reader: ← / → pages · + / − zoom · Esc close</span>
          <span>Speed reader: Space play/pause · ← / → step</span>
          <span>AI chat: Enter send · Shift+Enter newline</span>
          <span>Dialogs: Tab trap · Escape close</span>
        </div>
        <p className="text-xs" style={{ color: "var(--muted)" }}>Architecture, data-flow, migration, API compatibility, risk and dependency notes are in <code>docs/</code>.</p>
      </Card>

      <Modal
        open={connectOpen}
        title="Connect metadata sync"
        description="The token is sent once to the Worker and exchanged for a signed HttpOnly cookie."
        onClose={() => { setConnectOpen(false); setSyncToken(""); }}
        width="sm"
        footer={<><Button onClick={() => { setConnectOpen(false); setSyncToken(""); }}>Cancel</Button><Button variant="primary" onClick={() => void connect()} disabled={!syncToken.trim() || busy}>Connect</Button></>}
      >
        <div className="space-y-3">
          <label className="block space-y-1"><span className="label">Owner ID</span><input className="input" value={syncOwner} onChange={(event) => setSyncOwner(event.target.value)} autoComplete="username" /></label>
          <label className="block space-y-1"><span className="label">Server sync token</span><input className="input" type="password" value={syncToken} onChange={(event) => setSyncToken(event.target.value)} autoComplete="current-password" /></label>
          <p className="text-xs" style={{ color: "var(--muted)" }}>Use the same <code>SYNC_TOKEN</code> configured with <code>wrangler secret put</code>. The value is not saved by the app.</p>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmClear}
        title="Clear all local data?"
        message="This deletes documents, source files, annotations, notes, conversations, audio jobs and preferences from this browser. Export a backup first if needed."
        confirmLabel="Clear everything"
        danger
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => void clearData()}
      />

      <Modal open={licensesOpen} title="Third-party and model notes" onClose={() => setLicensesOpen(false)} width="lg">
        <div className="space-y-3 text-sm" style={{ color: "var(--muted)" }}>
          <p><strong style={{ color: "var(--text)" }}>App code:</strong> original TypeScript implementation for this repository. ReadEra was used only as a product/UX reference; no source, assets, logos or exact screens were copied.</p>
          <p><strong style={{ color: "var(--text)" }}>Awaaz / OpenReader / ts-fsrs:</strong> MIT-licensed projects studied for chunking, playback-plan and scheduling concepts; logic here is independently implemented. ts-fsrs 4.5.2 is bundled as a dependency.</p>
          <p><strong style={{ color: "var(--text)" }}>PDF.js:</strong> Apache-2.0, used for rendering and its selectable text layer. EPUB/DOCX parsing uses JSZip (MIT/GPLv3 dual license) and DOMPurify (Apache-2.0/MPL-2.0 dual license).</p>
          <p><strong style={{ color: "var(--text)" }}>Models:</strong> no large model is downloaded automatically. Kokoro-ready TTS requires a self-hosted endpoint; verify the chosen model&apos;s licence before enabling. GLM/OpenAI-compatible providers require server-side keys; Ollama models are user-installed.</p>
          <p>See <code>THIRD_PARTY_NOTICES.md</code> and <code>docs/DEPENDENCY_AUDIT.md</code> for complete notes.</p>
        </div>
      </Modal>
    </div>
  );
}

function RangeSetting({ label, min, max, step, value, suffix, onChange }: { label: string; min: number; max: number; step: number; value: number; suffix: string; onChange: (value: number) => void }) {
  return (
    <label className="block space-y-1">
      <span className="label flex justify-between"><span>{label}</span><span>{value}{suffix}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} className="w-full accent-[var(--accent)]" />
    </label>
  );
}
