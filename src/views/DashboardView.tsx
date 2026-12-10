import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowRight, BookOpen, Brain, Headphones, Sparkles, Target } from "lucide-react";
import { Badge, Button, Card, EmptyState, ProgressBar } from "@/components/ui";
import { ImportButton } from "@/components/ImportButton";
import {
  listAudiobooks,
  listDocuments,
  listFlashcards,
  listNotes,
  listReadingSessions,
} from "@/lib/db/localStore";
import { formatDuration, formatRelative, percentage } from "@/lib/format";
import { FEATURE_STATUS } from "@/lib/readera/features";
import { useApp } from "@/store/appStore";

export function DashboardView() {
  const docs = useLiveQuery(() => listDocuments(), [], []);
  const notes = useLiveQuery(() => listNotes(), [], []);
  const cards = useLiveQuery(() => listFlashcards(), [], []);
  const audio = useLiveQuery(() => listAudiobooks(), [], []);
  const sessions = useLiveQuery(() => listReadingSessions(), [], []);
  const openDocument = useApp((state) => state.openDocument);
  const setView = useApp((state) => state.setView);
  const preferences = useApp((state) => state.preferences);

  const active = useMemo(() => (docs ?? []).filter((doc) => !doc.deletedAt), [docs]);
  const recent = useMemo(
    () => [...active].sort((a, b) => (b.lastOpenedAt ?? b.createdAt) - (a.lastOpenedAt ?? a.createdAt)),
    [active],
  );
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const minutesToday = (sessions ?? [])
    .filter((session) => session.startedAt >= today.getTime())
    .reduce((sum, session) => sum + session.durationMs / 60_000, 0);
  const goal = Math.max(1, preferences.dailyGoalMinutes || 25);
  const due = (cards ?? []).filter((card) => (card.dueAt ?? 0) <= Date.now()).length;
  const continueDoc = recent.find((doc) => doc.progress.percentage > 0 && doc.progress.percentage < 100) ?? recent[0];

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <section className="panel relative overflow-hidden p-5 md:p-8">
        <div className="absolute -right-12 -top-16 h-56 w-56 rounded-full bg-counsel-ember/20 blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-col justify-between gap-5 md:flex-row md:items-center">
          <div>
            <Badge tone="ember">Local-first · private by design</Badge>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight md:text-4xl">
              Read deeply. <span className="text-counsel-glow">Remember longer.</span>
            </h1>
            <p className="mt-3 max-w-2xl text-sm md:text-base" style={{ color: "var(--muted)" }}>
              A professional reading environment with grounded AI, resumable narration and spaced repetition.
              Your documents and conversations never leave this device unless you explicitly enable metadata sync.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {continueDoc ? (
                <Button variant="primary" onClick={() => void openDocument(continueDoc.id)}>
                  <BookOpen size={16} /> Continue “{continueDoc.title.slice(0, 28)}”
                </Button>
              ) : (
                <ImportButton label="Import your first document" />
              )}
              <Button onClick={() => setView("speed")}>Open Speed Reader</Button>
              <Button onClick={() => setView("study")}>Review today</Button>
            </div>
          </div>
          <img
            src="/brand/fire-counsel-flame.png"
            alt=""
            className="hidden h-40 w-32 object-contain opacity-90 lg:block"
            aria-hidden="true"
          />
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={<BookOpen size={18} />} label="Documents" value={active.length} hint={`${(notes ?? []).length} notes`} />
        <Stat icon={<Target size={18} />} label="Daily goal" value={`${Math.round(minutesToday)} / ${goal} min`} hint={`${percentage((minutesToday / goal) * 100)} complete`} />
        <Stat icon={<Brain size={18} />} label="Cards due" value={due} hint={`${(cards ?? []).length} total cards`} />
        <Stat icon={<Headphones size={18} />} label="Listening" value={(audio ?? []).length} hint={`${formatDuration((audio ?? []).reduce((sum, job) => sum + job.totalDurationMs, 0))} prepared`} />
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Recently opened</h2>
            <Button variant="ghost" className="text-xs" onClick={() => setView("library")}>View library <ArrowRight size={14} /></Button>
          </div>
          {recent.length === 0 ? (
            <EmptyState icon="📚" title="Nothing here yet" hint="Import a document to begin." action={<ImportButton />} />
          ) : (
            <div className="space-y-3">
              {recent.slice(0, 5).map((doc) => (
                <button key={doc.id} onClick={() => void openDocument(doc.id)} className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-[var(--surface-3)]">
                  <div className="flex h-10 w-10 items-center justify-center rounded bg-[var(--surface-3)] text-counsel-glow"><BookOpen size={18} /></div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{doc.title}</div>
                    <div className="text-xs" style={{ color: "var(--muted)" }}>{doc.format.toUpperCase()} · {formatRelative(doc.lastOpenedAt ?? doc.createdAt)}</div>
                    <div className="mt-2"><ProgressBar value={doc.progress.percentage} label={`${doc.title} progress`} /></div>
                  </div>
                  <span className="text-xs" style={{ color: "var(--muted)" }}>{percentage(doc.progress.percentage)}</span>
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <div className="mb-3 flex items-center gap-2"><Sparkles size={18} className="text-counsel-glow" /><h2 className="font-semibold">Today&apos;s focus</h2></div>
          <div className="space-y-2 text-sm">
            <button className="flex w-full items-center justify-between rounded-lg p-3 text-left hover:bg-[var(--surface-3)]" onClick={() => setView("study")}>
              <span>Review due cards</span><Badge tone={due ? "ember" : "good"}>{due} due</Badge>
            </button>
            <button className="flex w-full items-center justify-between rounded-lg p-3 text-left hover:bg-[var(--surface-3)]" onClick={() => setView("ai")}>
              <span>Ask a grounded question</span><ArrowRight size={14} />
            </button>
            <button className="flex w-full items-center justify-between rounded-lg p-3 text-left hover:bg-[var(--surface-3)]" onClick={() => setView("listen")}>
              <span>Open Listen Vault</span><ArrowRight size={14} />
            </button>
          </div>
          <div className="mt-4 border-t pt-4" style={{ borderColor: "var(--line)" }}>
            <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>Feature honesty</h3>
            <p className="mt-2 text-xs" style={{ color: "var(--muted)" }}>
              {FEATURE_STATUS.filter((item) => item.status === "working").length} working · {FEATURE_STATUS.filter((item) => item.status === "prepared").length} prepared · {FEATURE_STATUS.filter((item) => item.status === "later").length} later
            </p>
            <Button variant="ghost" className="mt-1 px-0 text-xs" onClick={() => setView("settings")}>See full status table</Button>
          </div>
        </Card>
      </section>
    </div>
  );
}

function Stat({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: number | string; hint: string }) {
  return (
    <Card className="flex items-start gap-3">
      <div className="rounded-lg bg-counsel-ember/15 p-2 text-counsel-glow">{icon}</div>
      <div>
        <div className="text-xs uppercase tracking-wide" style={{ color: "var(--muted)" }}>{label}</div>
        <div className="mt-1 text-2xl font-semibold">{value}</div>
        <div className="text-xs" style={{ color: "var(--muted)" }}>{hint}</div>
      </div>
    </Card>
  );
}
