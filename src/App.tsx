import { useEffect, useState, type ReactNode } from "react";
import {
  BookMarked, BookOpen, Brain, Headphones, LayoutDashboard, Library, Menu,
  MoreHorizontal, NotebookPen, Pause, Play, Search, Settings, SkipBack, SkipForward,
  Sparkles, X, Zap, type LucideIcon,
} from "lucide-react";
import { Badge, Button, Modal, ProgressBar, Spinner } from "@/components/ui";
import { ImportButton } from "@/components/ImportButton";
import { Logo } from "@/components/Logo";
import { audioEngine, type PlayerSnapshot } from "@/lib/tts/engine";
import { useApp, usePlayerSnapshot } from "@/store/appStore";
import type { View } from "@/types";
import { AIView } from "@/views/AIView";
import { DashboardView } from "@/views/DashboardView";
import { DictionaryView } from "@/views/DictionaryView";
import { LibraryView } from "@/views/LibraryView";
import { ListenView } from "@/views/ListenView";
import { NotesView } from "@/views/NotesView";
import { ReaderView } from "@/views/ReaderView";
import { ResearchView } from "@/views/ResearchView";
import { SettingsView } from "@/views/SettingsView";
import { SpeedView } from "@/views/SpeedView";
import { StudyView } from "@/views/StudyView";

interface NavItem {
  id: View;
  label: string;
  icon: LucideIcon;
  group: "Workspace" | "Learn" | "System";
}

const NAV: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard, group: "Workspace" },
  { id: "library", label: "Library", icon: Library, group: "Workspace" },
  { id: "reader", label: "Reader", icon: BookOpen, group: "Workspace" },
  { id: "listen", label: "Listen Vault", icon: Headphones, group: "Workspace" },
  { id: "speed", label: "Fast Reader", icon: Zap, group: "Workspace" },
  { id: "study", label: "Study & Reviews", icon: Brain, group: "Learn" },
  { id: "dictionary", label: "Dictionary", icon: BookMarked, group: "Learn" },
  { id: "notes", label: "Smart Notes", icon: NotebookPen, group: "Learn" },
  { id: "research", label: "Research Desk", icon: Search, group: "Learn" },
  { id: "ai", label: "Grounded AI", icon: Sparkles, group: "Learn" },
  { id: "settings", label: "Settings", icon: Settings, group: "System" },
];

const MOBILE_PRIMARY: View[] = ["dashboard", "library", "reader", "listen", "study"];

function renderView(view: View): ReactNode {
  switch (view) {
    case "dashboard": return <DashboardView />;
    case "library": return <LibraryView />;
    case "reader": return <ReaderView />;
    case "listen": return <ListenView />;
    case "speed": return <SpeedView />;
    case "study": return <StudyView />;
    case "dictionary": return <DictionaryView />;
    case "notes": return <NotesView />;
    case "research": return <ResearchView />;
    case "ai": return <AIView />;
    case "settings": return <SettingsView />;
    default: return <DashboardView />;
  }
}

export function App() {
  const view = useApp((state) => state.view);
  const setView = useApp((state) => state.setView);
  const hydrated = useApp((state) => state.hydrated);
  const hydrate = useApp((state) => state.hydrate);
  const sidebarOpen = useApp((state) => state.sidebarOpen);
  const setSidebarOpen = useApp((state) => state.setSidebarOpen);
  const activeDocument = useApp((state) => state.activeDocument);
  const searchQuery = useApp((state) => state.searchQuery);
  const setSearchQuery = useApp((state) => state.setSearchQuery);
  const busy = useApp((state) => state.busy);
  const toasts = useApp((state) => state.toasts);
  const dismissToast = useApp((state) => state.dismissToast);
  const player = usePlayerSnapshot();
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    void hydrate().catch((error: Error) => console.error("Hydration failed", error));
  }, [hydrate]);

  if (!hydrated) {
    return (
      <div className="bg-ai flex h-dvh items-center justify-center">
        <div className="panel px-6 py-4"><Spinner label="Opening your local library…" /></div>
      </div>
    );
  }

  const fullHeight = view === "reader" || view === "ai";

  return (
    <div className="bg-ai flex h-dvh overflow-hidden">
      <aside className="desktop-only hidden w-60 shrink-0 flex-col border-r backdrop-blur md:flex" style={{ borderColor: "var(--line)", background: "color-mix(in srgb, var(--surface) 88%, transparent)" }}>
        <div className="border-b px-4 py-3" style={{ borderColor: "var(--line)" }}><Logo /></div>
        <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-3" aria-label="Main navigation"><NavList view={view} onNavigate={setView} /></nav>
        <div className="border-t p-3 text-xs" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
          <div className="flex items-center justify-between"><span>Local-first</span><Badge tone="good">Private</Badge></div>
          <p className="mt-1 leading-relaxed">Documents, chat and audio stay in this browser.</p>
        </div>
      </aside>

      {sidebarOpen && (
        <>
          <div className="scrim md:hidden" onClick={() => setSidebarOpen(false)} aria-hidden="true" />
          <aside className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r shadow-panel md:hidden" style={{ background: "var(--surface)", borderColor: "var(--line)" }} aria-label="Mobile navigation">
            <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "var(--line)" }}><Logo /><Button variant="ghost" className="px-2" onClick={() => setSidebarOpen(false)} aria-label="Close navigation"><X size={16} /></Button></div>
            <nav className="min-h-0 flex-1 overflow-y-auto p-3"><NavList view={view} onNavigate={(next) => { setView(next); setSidebarOpen(false); }} /></nav>
          </aside>
        </>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-2 backdrop-blur md:px-4" style={{ borderColor: "var(--line)", background: "color-mix(in srgb, var(--surface) 76%, transparent)" }}>
          <Button variant="ghost" className="px-2 md:hidden" onClick={() => setSidebarOpen(true)} aria-label="Open navigation"><Menu size={18} /></Button>
          <div className="md:hidden"><Logo compact /></div>
          <div className="hidden min-w-0 flex-1 items-center gap-2 md:flex">
            <span className="truncate text-sm font-medium">{NAV.find((item) => item.id === view)?.label}</span>
            {activeDocument && <button className="chip max-w-52 truncate hover:border-[var(--accent)]" onClick={() => setView("reader")} title={`Open ${activeDocument.title}`}>📖 {activeDocument.title}</button>}
          </div>
          <div className="relative ml-auto hidden min-w-0 max-w-sm flex-1 items-center sm:flex">
            <Search size={15} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 opacity-60" />
            <input
              className="input py-1.5 pl-8 pr-8 text-sm"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") setView("library"); }}
              placeholder="Search library (Enter)"
              aria-label="Search library"
            />
            {searchQuery && <button className="absolute right-2" onClick={() => setSearchQuery("")} aria-label="Clear search"><X size={14} /></button>}
          </div>
          {busy && <span className="hidden sm:inline"><Spinner /></span>}
          <ImportButton compact label="Import document" />
        </header>

        <main className={`min-h-0 flex-1 ${fullHeight ? "overflow-hidden" : "overflow-y-auto"}`} id="main-content">
          {renderView(view)}
        </main>

        {player.jobId && <MiniPlayer player={player} onOpen={() => setView("listen")} />}

        <nav className="mobile-nav flex h-16 shrink-0 items-stretch justify-around px-1" aria-label="Mobile navigation">
          {MOBILE_PRIMARY.map((id) => {
            const item = NAV.find((entry) => entry.id === id)!;
            const Icon = item.icon;
            return (
              <button key={id} onClick={() => setView(id)} aria-current={view === id ? "page" : undefined} className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] ${view === id ? "text-counsel-glow" : ""}`} style={view === id ? undefined : { color: "var(--muted)" }}>
                <Icon size={18} /><span className="truncate">{item.label.split(" ")[0]}</span>
              </button>
            );
          })}
          <button onClick={() => setMoreOpen(true)} className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[10px]" style={{ color: "var(--muted)" }} aria-label="More sections"><MoreHorizontal size={18} /><span>More</span></button>
        </nav>
      </div>

      <Modal open={moreOpen} title="All sections" onClose={() => setMoreOpen(false)} width="sm">
        <div className="grid grid-cols-2 gap-2">
          {NAV.map((item) => {
            const Icon = item.icon;
            return <Button key={item.id} className="justify-start" variant={view === item.id ? "primary" : "default"} onClick={() => { setView(item.id); setMoreOpen(false); }}><Icon size={15} /> {item.label}</Button>;
          })}
        </div>
      </Modal>

      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-3 md:bottom-24" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast pointer-events-auto ${toast.tone === "error" ? "border-counsel-bad/60" : toast.tone === "success" ? "border-counsel-good/60" : ""}`} role={toast.tone === "error" ? "alert" : "status"}>
            <span className="text-sm">{toast.message}</span>
            {toast.action && <Button className="px-2 py-1 text-xs" onClick={() => { toast.action?.onClick(); dismissToast(toast.id); }}>{toast.action.label}</Button>}
            <Button variant="ghost" className="px-1 py-1" onClick={() => dismissToast(toast.id)} aria-label="Dismiss notification"><X size={13} /></Button>
          </div>
        ))}
      </div>
    </div>
  );
}

function NavList({ view, onNavigate }: { view: View; onNavigate: (view: View) => void }) {
  const groups: NavItem["group"][] = ["Workspace", "Learn", "System"];
  return (
    <>
      {groups.map((group) => (
        <div key={group} className="mb-4">
          <h2 className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: "var(--muted)" }}>{group}</h2>
          {NAV.filter((item) => item.group === group).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`nav-item ${view === item.id ? "active" : ""}`}
                aria-current={view === item.id ? "page" : undefined}
              >
                <Icon size={17} /><span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      ))}
    </>
  );
}

function MiniPlayer({ player, onOpen }: { player: PlayerSnapshot; onOpen: () => void }) {
  return (
    <div className="mini-player flex shrink-0 flex-wrap items-center gap-2 px-3 py-2" aria-label="Persistent audio player">
      <button className="min-w-0 flex-1 text-left" onClick={onOpen}>
        <div className="truncate text-sm font-medium">🎧 {player.title}</div>
        <div className="text-xs" style={{ color: "var(--muted)" }}>Chunk {player.chunkIndex + 1} / {player.totalChunks} · {player.isPlaying ? "Playing" : "Paused"}</div>
      </button>
      <div className="hidden w-40 sm:block"><ProgressBar value={player.totalChunks ? ((player.chunkIndex + 1) / player.totalChunks) * 100 : 0} label="Playback progress" /></div>
      <Button variant="ghost" className="px-2" onClick={() => void audioEngine.previous()} aria-label="Previous chunk"><SkipBack size={15} /></Button>
      <Button variant="primary" className="px-3" onClick={() => player.isPlaying ? audioEngine.pause() : void audioEngine.resume()} aria-label={player.isPlaying ? "Pause narration" : "Resume narration"}>
        {player.isPlaying ? <Pause size={15} /> : <Play size={15} />}
      </Button>
      <Button variant="ghost" className="px-2" onClick={() => void audioEngine.next()} aria-label="Next chunk"><SkipForward size={15} /></Button>
      <Button variant="ghost" className="px-2" onClick={() => audioEngine.close()} aria-label="Close player"><X size={15} /></Button>
    </div>
  );
}
