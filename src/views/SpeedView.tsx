import { useEffect, useMemo, useRef, useState } from "react";
import { Gauge, Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { Badge, Button, Card, EmptyState, ProgressBar } from "@/components/ui";
import { session } from "@/lib/docSession";
import { putReadingSession } from "@/lib/db/localStore";
import { formatORP, tokenize } from "@/lib/text/tokenizer";
import { useApp } from "@/store/appStore";

export function SpeedView() {
  const doc = useApp((state) => state.activeDocument);
  const selectionText = useApp((state) => state.speedText);
  const setSpeedText = useApp((state) => state.setSpeedText);
  const preferences = useApp((state) => state.preferences);
  const updatePreferences = useApp((state) => state.updatePreferences);
  const notify = useApp((state) => state.notify);
  const setView = useApp((state) => state.setView);
  const [wpm, setWpm] = useState(preferences.defaultWpm || 300);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const startedAt = useRef(Date.now());
  const presented = useRef(0);
  const saved = useRef(false);

  const source = selectionText || session.fullText || doc?.fullText || doc?.pageText?.join("\n\n") || "";
  const tokens = useMemo(() => tokenize(source).filter((token) => token.text.trim()), [source]);

  useEffect(() => {
    setIndex(0);
    setPlaying(false);
    saved.current = false;
  }, [source]);

  useEffect(() => {
    if (!playing || tokens.length === 0) return;
    if (index >= tokens.length) {
      setPlaying(false);
      void saveSession(true);
      return;
    }
    const token = tokens[index];
    const delay = Math.max(80, (60_000 / wpm) * token.pause * token.emphasis);
    const timer = setTimeout(() => {
      presented.current += 1;
      setIndex((value) => value + 1);
    }, delay);
    return () => clearTimeout(timer);
  }, [playing, index, wpm, tokens]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.code === "Space") {
        event.preventDefault();
        togglePlay();
      }
      if (event.key === "ArrowLeft") setIndex((value) => Math.max(0, value - 1));
      if (event.key === "ArrowRight") setIndex((value) => Math.min(tokens.length - 1, value + 1));
      if (event.key === "Escape") setPlaying(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function saveSession(completed: boolean) {
    if (saved.current || presented.current === 0) return;
    saved.current = true;
    const durationMs = Math.max(1, Date.now() - startedAt.current);
    await putReadingSession({
      id: `rsvp_${crypto.randomUUID()}`,
      documentId: doc?.id,
      mode: "rsvp",
      wpm,
      wordsPresented: presented.current,
      wordsCompleted: completed ? tokens.length : index,
      durationMs,
      metadata: { source: selectionText ? "selection" : "document" },
      startedAt: startedAt.current,
    });
  }

  function togglePlay() {
    if (tokens.length === 0) return;
    if (!playing) {
      if (index >= tokens.length) setIndex(0);
      startedAt.current = Date.now();
      presented.current = 0;
      saved.current = false;
      setPlaying(true);
    } else {
      setPlaying(false);
      void saveSession(false);
    }
  }

  function reset() {
    setPlaying(false);
    void saveSession(false);
    setIndex(0);
    presented.current = 0;
    saved.current = false;
  }

  if (!source.trim()) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <Card><EmptyState icon="⚡" title="No text to speed-read" hint="Open a document or select a passage in the reader." action={<Button onClick={() => setView("library")}>Open library</Button>} /></Card>
      </div>
    );
  }

  const current = tokens[Math.min(index, tokens.length - 1)];
  const orp = current ? formatORP(current.text) : { before: "", focus: "", after: "" };
  const contextBefore = tokens.slice(Math.max(0, index - 5), index).map((token) => token.text).join(" ");
  const contextAfter = tokens.slice(index + 1, index + 6).map((token) => token.text).join(" ");

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-counsel-glow">Fast Reader · RSVP</p>
          <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Read at your pace</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>Optimal recognition point highlighting, punctuation-aware pauses, and local session history.</p>
        </div>
        <div className="flex gap-2">
          {selectionText && <Button onClick={() => setSpeedText(null)}>Use full document</Button>}
          <Button variant="ghost" onClick={() => setView("reader")}>Back to reader</Button>
        </div>
      </header>

      <Card className="space-y-6 py-8">
        <div className="flex flex-wrap items-center justify-center gap-3 text-xs" style={{ color: "var(--muted)" }}>
          <Badge tone="ember">{wpm} WPM</Badge>
          <span>{tokens.length} tokens</span>
          <span>{selectionText ? "Selected passage" : doc?.title ?? "Text"}</span>
        </div>
        <div className="mx-auto flex min-h-40 max-w-3xl items-center justify-center rounded-xl border px-4 py-8" style={{ borderColor: "var(--line)", background: "var(--surface)" }}>
          <div className="font-mono text-3xl tracking-tight sm:text-5xl" aria-live="polite" aria-atomic="true">
            <span>{orp.before}</span>
            <span className="text-counsel-glow">{orp.focus}</span>
            <span>{orp.after}</span>
          </div>
        </div>
        <p className="mx-auto max-w-3xl text-center text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
          <span>{contextBefore}</span> <mark className="highlight-word">{current?.text ?? ""}</mark> <span>{contextAfter}</span>
        </p>
        <div className="mx-auto max-w-3xl space-y-2">
          <ProgressBar value={tokens.length ? ((index + 1) / tokens.length) * 100 : 0} label="RSVP progress" />
          <input type="range" min={0} max={Math.max(0, tokens.length - 1)} value={index} onChange={(event) => setIndex(Number(event.target.value))} className="w-full accent-[var(--accent)]" aria-label="Seek word" />
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button onClick={() => setIndex((value) => Math.max(0, value - 10))} aria-label="Back ten words"><SkipBack size={16} /></Button>
          <Button variant="primary" onClick={togglePlay}>{playing ? <><Pause size={16} /> Pause</> : <><Play size={16} /> {index >= tokens.length ? "Restart" : "Start"}</>}</Button>
          <Button onClick={() => setIndex((value) => Math.min(tokens.length - 1, value + 10))} aria-label="Forward ten words"><SkipForward size={16} /></Button>
          <Button onClick={reset} aria-label="Reset"><RotateCcw size={16} /></Button>
        </div>
      </Card>

      <Card className="grid gap-4 md:grid-cols-2">
        <label className="space-y-2">
          <span className="label flex items-center gap-2"><Gauge size={14} /> Speed · {wpm} WPM</span>
          <input type="range" min="100" max="1000" step="25" value={wpm} onChange={(event) => setWpm(Number(event.target.value))} onPointerUp={() => void updatePreferences({ defaultWpm: wpm })} className="w-full accent-[var(--accent)]" />
          <span className="block text-xs" style={{ color: "var(--muted)" }}>Start around 250–350 WPM; punctuation and long words add brief pauses.</span>
        </label>
        <div className="text-sm" style={{ color: "var(--muted)" }}>
          <h2 className="font-semibold" style={{ color: "var(--text)" }}>Keyboard</h2>
          <p className="mt-1">Space: play/pause · ←/→: move one word · Esc: pause</p>
          <p className="mt-2">Sessions are saved locally and count toward your daily reading goal.</p>
          <Button className="mt-3 text-xs" onClick={() => void saveSession(false).then(() => notify("Session saved", "success"))}>Save current session</Button>
        </div>
      </Card>
    </div>
  );
}
