import { useCallback, useEffect, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Play, Pause, Square, Download, Wand2, Headphones, Loader2 } from "lucide-react";
import { session } from "@/lib/docSession";
import { useApp } from "@/store/appStore";
import { buildProvider } from "@/lib/tts/getProvider";
import { buildNarrationChunks } from "@/lib/text/chunker";
import { NarrationEngine, type EngineState } from "@/lib/tts/engine";
import { KOKORO_VOICES } from "@/lib/tts/types";
import { db } from "@/lib/db/schema";
import { getBlob, listAudioJobs, putAudioJob, putBlob } from "@/lib/db/localStore";
import { Button, Spinner, EmptyState, Card } from "@/components/ui";
import { formatDuration } from "@/lib/format";
import type { AudioJob } from "@/types";

export function ListenView() {
  const activeDocId = useApp((s) => s.activeDocId);
  const tts = useApp((s) => s.tts);
  const setTts = useApp((s) => s.setTts);
  const doc = useLiveQuery(() => (activeDocId ? db.documents.get(activeDocId) : undefined), [activeDocId]);

  const engineRef = useRef<NarrationEngine | null>(null);
  const [state, setState] = useState<EngineState>("idle");
  const [progress, setProgress] = useState({ elapsed: 0, total: 0 });
  const [activeSeg, setActiveSeg] = useState(0);
  const [activeWord, setActiveWord] = useState(-1);
  const [segments, setSegments] = useState<string[]>([]);
  const [words, setWords] = useState<string[]>([]);
  const [chunkProgress, setChunkProgress] = useState<{ done: number; total: number } | null>(null);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const jobs = useLiveQuery(() => listAudioJobs(activeDocId ?? undefined), [activeDocId], [] as AudioJob[]);

  function ensureEngine() {
    if (!engineRef.current) {
      const engine = new NarrationEngine();
      engine.setProvider(buildProvider(tts.provider));
      engine.setCallbacks({
        onState: setState,
        onProgress: (e, t) => setProgress({ elapsed: e, total: t }),
        onSegment: (s) => setActiveSeg(s),
        onWord: (_s, w) => setActiveWord(w),
        onEnded: () => {
          setActiveWord(-1);
        },
      });
      engineRef.current = engine;
    } else {
      engineRef.current.setProvider(buildProvider(tts.provider));
    }
    return engineRef.current;
  }

  const build = useCallback(async () => {
    if (!doc || !activeDocId) return;
    setBuilding(true);
    setError(null);
    setChunkProgress(null);
    try {
      const text = await session.ensureFullText();
      const chunks = buildNarrationChunks(text, { maxChars: 400 });
      if (chunks.length === 0) throw new Error("No text could be extracted from this document.");
      const engine = ensureEngine();
      await engine.prepare(chunks, {
        voice: tts.voiceId,
        speed: tts.speed,
        persist: true,
        onChunk: (done, total) => setChunkProgress({ done, total }),
      });
      setSegments(chunks.map((c) => c.text));
      setWords(chunks[0]?.words ?? []);
      // Persist the completed audiobook (WAV + manifest) and a job record.
      const bundle = await engine.buildAudiobook({
        title: doc.title,
        author: doc.author,
        voiceId: tts.voiceId,
        speed: tts.speed,
        docId: doc.id,
        createdAt: Date.now(),
      });
      const jobId = `job_${Date.now()}`;
      await putBlob(`audiobook:${jobId}.wav`, bundle.wav, "audio/wav");
      await putBlob(`audiobook:${jobId}.vtt`, new Blob([bundle.vtt], { type: "text/vtt" }), "text/vtt");
      await putBlob(`audiobook:${jobId}.manifest.json`, new Blob([bundle.manifest], { type: "application/json" }), "application/json");
      const job: AudioJob = {
        id: jobId,
        docId: doc.id,
        title: doc.title,
        voiceId: tts.voiceId,
        speed: tts.speed,
        status: "done",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        chunks: chunks.map((c, i) => ({
          id: `${jobId}_${i}`,
          jobId,
          index: i,
          text: c.text,
          textHash: "",
          status: "done",
          retryCount: 0,
          durationMs: 0,
        })),
        outputFormat: "wav",
        totalDurationMs: engine.getTotalMs(),
      };
      await putAudioJob(job);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBuilding(false);
    }
  }, [doc, activeDocId, tts]);

  // keep the transcript panel in sync with the active segment
  useEffect(() => {
    const engine = engineRef.current;
    if (engine) setWords(engine.getSegments()[activeSeg]?.words ?? []);
  }, [activeSeg]);

  function play() {
    const engine = ensureEngine();
    if (state === "paused") engine.resume();
    else void engine.play();
  }

  async function download(job: AudioJob) {
    const wav = await getBlob(`audiobook:${job.id}.wav`);
    if (!wav) return;
    const url = URL.createObjectURL(wav);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${job.title}.wav`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!doc) {
    return <EmptyState icon={<Headphones size={40} className="text-counsel-muted" />} title="Open a document to listen" hint="Select a document from your Library first." />;
  }

  return (
    <div className="flex flex-col h-full">
      <header className="flex items-center justify-between px-6 py-4 border-b border-counsel-line">
        <div>
          <h1 className="text-lg font-semibold flex items-center gap-2"><Headphones size={18} /> Listen Studio</h1>
          <p className="text-xs text-counsel-muted">{doc.title}</p>
        </div>
        <div className="flex items-center gap-2">
          <select className="input w-44" value={tts.voiceId} onChange={(e) => setTts({ voiceId: e.target.value })}>
            {KOKORO_VOICES.map((v) => (
              <option key={v.id} value={v.id}>{v.label}</option>
            ))}
          </select>
          <select className="input w-24" value={tts.speed} onChange={(e) => setTts({ speed: Number(e.target.value) })}>
            {[0.75, 1, 1.25, 1.5, 2].map((s) => <option key={s} value={s}>{s}x</option>)}
          </select>
          <Button variant="primary" onClick={build} disabled={building}>
            {building ? <Loader2 size={16} className="animate-spin" /> : <Wand2 size={16} />} {building ? "Generating…" : "Generate audiobook"}
          </Button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {error && <div className="panel p-3 text-counsel-bad text-sm">{error}</div>}
        {chunkProgress && (
          <div className="text-sm text-counsel-ash flex items-center gap-2">
            <Spinner /> Generating chunk {chunkProgress.done}/{chunkProgress.total}
          </div>
        )}

        {/* Transport + synced transcript */}
        <Card>
          <div className="flex items-center gap-3 mb-4">
            <Button onClick={play} disabled={state === "idle" || state === "preparing"}>
              {state === "playing" ? <Pause size={16} /> : <Play size={16} />} {state === "playing" ? "Pause" : "Play"}
            </Button>
            <Button onClick={() => engineRef.current?.stop()} disabled={state === "idle"}>
              <Square size={16} /> Stop
            </Button>
            <div className="flex-1">
              <input type="range" min={0} max={Math.max(1, progress.total)} value={progress.elapsed} className="w-full accent-counsel-ember" readOnly />
            </div>
            <span className="text-xs text-counsel-muted tabular-nums">
              {formatDuration(progress.elapsed)} / {formatDuration(progress.total)}
            </span>
          </div>
          <p className="text-xs text-counsel-muted mb-2">Synchronized transcript</p>
          <div className="reader-prose text-[16px] leading-relaxed max-h-64 overflow-y-auto">
            {words.length === 0 ? (
              <span className="text-counsel-muted">Press Generate, then Play to see word-level highlighting.</span>
            ) : (
              words.map((w, i) => (
                <span key={i} className={i === activeWord ? "highlight-word" : ""}>{w} </span>
              ))
            )}
          </div>
        </Card>

        {/* Listen Vault */}
        <div>
          <h2 className="text-sm font-semibold text-counsel-ash mb-2">Listen Vault</h2>
          {jobs.length === 0 && <p className="text-xs text-counsel-muted">Generated audiobooks appear here and persist offline.</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {jobs.map((job) => (
              <Card key={job.id} className="flex items-center justify-between">
                <div>
                  <div className="font-medium">{job.title}</div>
                  <div className="text-xs text-counsel-muted">{job.voiceId} · {job.speed}x · {formatDuration(job.totalDurationMs)}</div>
                </div>
                <Button variant="ghost" onClick={() => download(job)}><Download size={15} /></Button>
              </Card>
            ))}
          </div>
        </div>

        <p className="text-xs text-counsel-muted max-w-2xl">
          Narration uses Kokoro (loaded in-browser via WASM/WebGPU) for natural, no-per-character-cost speech.
          If Kokoro is unavailable, the browser's built-in SpeechSynthesis is used as a fallback. Word-level
          highlighting is aligned proportionally to each generated segment; exported audiobooks include WAV audio,
          WebVTT subtitles and a JSON manifest (OpenReader-style).
        </p>
      </div>
    </div>
  );
}
