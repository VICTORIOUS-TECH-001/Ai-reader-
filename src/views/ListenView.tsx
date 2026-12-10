import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Download, Headphones, Pause, Play, RefreshCw, SkipBack, SkipForward, Trash2 } from "lucide-react";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ProgressBar, Spinner } from "@/components/ui";
import { exportAudioJob } from "@/lib/audio/export";
import { listAudiobooks, listDocuments, deleteAudioJob } from "@/lib/db/localStore";
import { formatDuration, formatRelative } from "@/lib/format";
import { getTTSProvider } from "@/lib/tts/getProvider";
import { audioEngine } from "@/lib/tts/engine";
import type { TTSMode } from "@/lib/tts/types";
import { useApp, usePlayerSnapshot } from "@/store/appStore";

export function ListenView() {
  const docs = useLiveQuery(() => listDocuments(), [], []);
  const jobs = useLiveQuery(() => listAudiobooks(), [], []);
  const activeDocument = useApp((state) => state.activeDocument);
  const preferences = useApp((state) => state.preferences);
  const updatePreferences = useApp((state) => state.updatePreferences);
  const notify = useApp((state) => state.notify);
  const player = usePlayerSnapshot();
  const [docId, setDocId] = useState(activeDocument?.id ?? "");
  const [mode, setMode] = useState<TTSMode>(preferences.ttsMode);
  const [voiceId, setVoiceId] = useState(preferences.ttsVoice);
  const [speed, setSpeed] = useState(preferences.ttsSpeed);
  const [voices, setVoices] = useState<Array<{ id: string; name: string; language: string }>>([]);
  const [fromPage, setFromPage] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!docId && docs?.[0]) setDocId(docs[0].id);
    if (activeDocument?.id) setDocId(activeDocument.id);
  }, [docs, activeDocument?.id, docId]);

  useEffect(() => {
    let cancelled = false;
    async function loadVoices() {
      const provider = getTTSProvider(mode);
      const list = await provider.listVoices();
      if (!cancelled) {
        setVoices(list);
        if (list.length && !list.some((voice) => voice.id === voiceId)) setVoiceId(list[0].id);
      }
    }
    void loadVoices();
    const onChange = () => void loadVoices();
    if ("speechSynthesis" in window) window.speechSynthesis.addEventListener?.("voiceschanged", onChange);
    return () => {
      cancelled = true;
      if ("speechSynthesis" in window) window.speechSynthesis.removeEventListener?.("voiceschanged", onChange);
    };
  }, [mode, voiceId]);

  const selectedDoc = useMemo(() => (docs ?? []).find((doc) => doc.id === docId), [docs, docId]);
  const currentPage = activeDocument?.id === docId ? activeDocument.progress.page ?? 1 : 1;

  async function createJob() {
    if (!selectedDoc) {
      notify("Choose a document first", "error");
      return;
    }
    setBusy(true);
    try {
      await updatePreferences({ ttsMode: mode, ttsVoice: voiceId, ttsSpeed: speed });
      const sourceText = fromPage ? selectedDoc.pageText?.slice(Math.max(0, currentPage - 1)).join("\n\n") : undefined;
      const job = await audioEngine.createJob(selectedDoc, {
        mode,
        voiceId,
        speed,
        sourceText,
        page: fromPage ? currentPage : undefined,
      });
      notify(`${job.totalChunks} narration chunks prepared`, "success");
      if (mode === "server") await audioEngine.prepare(job.id);
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function play(jobId: string) {
    await audioEngine.play(jobId);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-counsel-glow">Listen Vault</p>
        <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Resumable read-aloud jobs</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
          Chunks, hashes, retry state and generated audio are saved locally. Browser speech works offline; WAV export requires a configured self-hosted TTS endpoint.
        </p>
      </header>

      <Card className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1">
            <span className="label">Document</span>
            <select className="input" value={docId} onChange={(event) => setDocId(event.target.value)}>
              <option value="">Choose a document</option>
              {(docs ?? []).map((doc) => <option key={doc.id} value={doc.id}>{doc.title}</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <span className="label">Provider</span>
            <select className="input" value={mode} onChange={(event) => setMode(event.target.value as TTSMode)}>
              <option value="browser">Browser speech · offline</option>
              <option value="server">Self-hosted TTS · Kokoro-ready</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="label">Voice</span>
            <select className="input" value={voiceId} onChange={(event) => setVoiceId(event.target.value)}>
              {voices.length === 0 && <option value="">System default</option>}
              {voices.map((voice) => <option key={voice.id} value={voice.id}>{voice.name} ({voice.language})</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <span className="label">Speed · {speed.toFixed(2)}×</span>
            <input type="range" min="0.5" max="2" step="0.05" value={speed} onChange={(event) => setSpeed(Number(event.target.value))} className="w-full accent-[var(--accent)]" />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={fromPage} disabled={!selectedDoc?.pageText?.length} onChange={(event) => setFromPage(event.target.checked)} />
            Start from current page ({currentPage})
          </label>
          <Button variant="primary" onClick={() => void createJob()} disabled={busy || !selectedDoc}>
            {busy ? <Spinner label="Preparing" /> : <><Headphones size={16} /> Create narration job</>}
          </Button>
          <span className="text-xs" style={{ color: "var(--muted)" }}>
            {mode === "browser" ? "Browser speech cannot be captured as audio; export includes manifest and text only." : "Server endpoint must return WAV/PCM audio; no model is downloaded automatically."}
          </span>
        </div>
      </Card>

      {player.jobId && (
        <Card className="space-y-3 border-counsel-ember/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">Now playing · {player.title}</h2>
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                Chunk {player.chunkIndex + 1} of {player.totalChunks} · {player.mode === "browser" ? "Browser speech" : "Self-hosted TTS"}
              </p>
            </div>
            <Badge tone={player.isPlaying ? "good" : "ember"}>{player.isPlaying ? "Playing" : player.isPreparing ? "Preparing" : "Paused"}</Badge>
          </div>
          <ProgressBar value={player.totalChunks ? ((player.chunkIndex + 1) / player.totalChunks) * 100 : 0} label="Playback position" />
          <input
            type="range"
            min={0}
            max={Math.max(0, player.totalChunks - 1)}
            value={player.chunkIndex}
            onChange={(event) => void audioEngine.seek(Number(event.target.value))}
            className="w-full accent-[var(--accent)]"
            aria-label="Seek narration chunk"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => void audioEngine.previous()} aria-label="Previous chunk"><SkipBack size={16} /></Button>
            {player.isPlaying ? <Button variant="primary" onClick={() => audioEngine.pause()}><Pause size={16} /> Pause</Button> : <Button variant="primary" onClick={() => void audioEngine.resume()}><Play size={16} /> Resume</Button>}
            <Button onClick={() => void audioEngine.next()} aria-label="Next chunk"><SkipForward size={16} /></Button>
            <label className="ml-auto flex items-center gap-2 text-xs">
              Rate {player.rate.toFixed(2)}×
              <input type="range" min="0.5" max="2" step="0.05" value={player.rate} onChange={(event) => audioEngine.setRate(Number(event.target.value))} className="w-28 accent-[var(--accent)]" />
            </label>
          </div>
          {player.error && <p className="text-sm text-counsel-bad" role="alert">{player.error}</p>}
        </Card>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Saved jobs ({jobs?.length ?? 0})</h2>
        {(jobs ?? []).length === 0 ? (
          <Card><EmptyState icon="🎧" title="No narration jobs yet" hint="Create a job above. It will appear here with resumable progress." /></Card>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {[...(jobs ?? [])].sort((a, b) => b.updatedAt - a.updatedAt).map((job) => {
              const progress = job.totalChunks ? (job.completedChunks / job.totalChunks) * 100 : 0;
              return (
                <Card key={job.id} className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-semibold">{job.title}</h3>
                      <p className="text-xs" style={{ color: "var(--muted)" }}>
                        {job.mode ?? "browser"} · {job.voiceId} · {formatRelative(job.updatedAt)} · {formatDuration(job.totalDurationMs)}
                      </p>
                    </div>
                    <Badge tone={job.status === "error" ? "bad" : job.status === "ready" || job.status === "complete" ? "good" : "ember"}>{job.status}</Badge>
                  </div>
                  <div className="text-xs" style={{ color: "var(--muted)" }}>{job.completedChunks}/{job.totalChunks} chunks · {(job.speed ?? 1).toFixed(2)}×</div>
                  <ProgressBar value={progress} label={`${job.title} generation progress`} />
                  {job.error && <p className="text-xs text-counsel-bad">{job.error}</p>}
                  <div className="flex flex-wrap gap-1.5">
                    <Button className="px-2 py-1 text-xs" onClick={() => void audioEngine.loadJob(job.id)}>Load</Button>
                    <Button className="px-2 py-1 text-xs" variant="primary" onClick={() => void play(job.id)}><Play size={13} /> Play</Button>
                    {job.status === "error" || job.completedChunks < job.totalChunks ? (
                      <Button className="px-2 py-1 text-xs" onClick={() => void audioEngine.retryFailed(job.id)}><RefreshCw size={13} /> Retry</Button>
                    ) : null}
                    <Button className="px-2 py-1 text-xs" onClick={() => void exportAudioJob(job.id).then((result) => notify(`${result.filename} exported${result.hasAudio ? "" : " · no audio capture available"}`, "success")).catch((error: Error) => notify(error.message, "error"))}><Download size={13} /> Export ZIP</Button>
                    <Button className="ml-auto px-2 py-1 text-xs" variant="ghost" aria-label={`Delete ${job.title}`} onClick={() => setConfirmDelete(job.id)}><Trash2 size={13} /></Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete audio job?"
        message="This removes the job manifest and cached generated audio. The source document remains in your library."
        confirmLabel="Delete job"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) {
            audioEngine.stop();
            void deleteAudioJob(confirmDelete).then(() => notify("Audio job deleted", "success"));
          }
          setConfirmDelete(null);
        }}
      />
    </div>
  );
}
