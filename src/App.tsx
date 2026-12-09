import { useEffect } from "react";
import { Logo } from "@/components/Logo";
import { useApp, type ViewKey } from "@/store/appStore";
import { LibraryView } from "@/views/LibraryView";
import { ReaderView } from "@/views/ReaderView";
import { ListenView } from "@/views/ListenView";
import { StudyView } from "@/views/StudyView";
import { AIView } from "@/views/AIView";
import { SettingsView } from "@/views/SettingsView";
import {
  BookOpen,
  Headphones,
  Library,
  Sparkles,
  Settings as SettingsIcon,
  BrainCircuit,
} from "lucide-react";

const NAV: { key: ViewKey; label: string; icon: React.ReactNode }[] = [
  { key: "library", label: "Library", icon: <Library size={18} /> },
  { key: "reader", label: "Reader", icon: <BookOpen size={18} /> },
  { key: "listen", label: "Listen", icon: <Headphones size={18} /> },
  { key: "study", label: "Study", icon: <BrainCircuit size={18} /> },
  { key: "ai", label: "Ask AI", icon: <Sparkles size={18} /> },
  { key: "settings", label: "Settings", icon: <SettingsIcon size={18} /> },
];

export function App() {
  const { view, setView, hydrate, readerTheme } = useApp();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  return (
    <div className="h-full w-full flex bg-ai text-counsel-mist">
      {/* Sidebar */}
      <aside className="w-60 shrink-0 border-r border-counsel-line bg-counsel-abyss/70 backdrop-blur flex flex-col">
        <div className="p-4 border-b border-counsel-line">
          <Logo />
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {NAV.map((n) => (
            <div
              key={n.key}
              className={`nav-item ${view === n.key ? "active" : ""}`}
              onClick={() => setView(n.key)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && setView(n.key)}
            >
              {n.icon}
              <span>{n.label}</span>
            </div>
          ))}
        </nav>
        <div className="p-3 border-t border-counsel-line text-[11px] text-counsel-muted">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-counsel-good animate-emberpulse" />
            Local-first · offline ready
          </div>
          <div className="mt-1">Theme: {readerTheme}</div>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 min-w-0 overflow-hidden flex flex-col">
        {view === "library" && <LibraryView />}
        {view === "reader" && <ReaderView />}
        {view === "listen" && <ListenView />}
        {view === "study" && <StudyView />}
        {view === "ai" && <AIView />}
        {view === "settings" && <SettingsView />}
      </main>
    </div>
  );
}
