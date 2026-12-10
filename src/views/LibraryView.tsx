import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { BookOpen, Download, FileText, Headphones, RotateCcw, Search, Trash2 } from "lucide-react";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ProgressBar } from "@/components/ui";
import { ImportButton } from "@/components/ImportButton";
import { exportAnnotations, exportDocumentText } from "@/lib/audio/export";
import {
  listDocuments,
  permanentlyDeleteDocument,
  restoreDocument,
  softDeleteDocument,
} from "@/lib/db/localStore";
import { formatBytes, formatRelative, percentage } from "@/lib/format";
import { useApp } from "@/store/appStore";
import type { StoredDocument } from "@/types";

type SortKey = "recent" | "title" | "size" | "progress";

export function LibraryView() {
  const docs = useLiveQuery(() => listDocuments(true), [], []);
  const [sort, setSort] = useState<SortKey>("recent");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const query = useApp((state) => state.searchQuery);
  const setQuery = useApp((state) => state.setSearchQuery);
  const openDocument = useApp((state) => state.openDocument);
  const setView = useApp((state) => state.setView);
  const notify = useApp((state) => state.notify);
  const readAloud = useApp((state) => state.readAloud);

  const active = useMemo(() => (docs ?? []).filter((doc) => !doc.deletedAt), [docs]);
  const trashed = useMemo(() => (docs ?? []).filter((doc) => doc.deletedAt), [docs]);
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = active.filter(
      (doc) =>
        !needle ||
        doc.title.toLowerCase().includes(needle) ||
        (doc.metadata.author as string | undefined)?.toLowerCase().includes(needle) ||
        doc.format.includes(needle),
    );
    return [...filtered].sort((a, b) => {
      if (sort === "title") return a.title.localeCompare(b.title);
      if (sort === "size") return b.size - a.size;
      if (sort === "progress") return b.progress.percentage - a.progress.percentage;
      return (b.lastOpenedAt ?? b.createdAt) - (a.lastOpenedAt ?? a.createdAt);
    });
  }, [active, query, sort]);

  async function remove(doc: StoredDocument) {
    await softDeleteDocument(doc.id);
    notify(`“${doc.title}” moved to trash.`, "info", {
      label: "Undo",
      onClick: () => void restoreDocument(doc.id).then(() => notify("Document restored", "success")),
    });
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-counsel-glow">Local library</p>
          <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Your documents</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
            Files stay on this device. Binary sources are stored in IndexedDB, never localStorage or Neon.
          </p>
        </div>
        <ImportButton onImported={() => setView("library")} />
      </header>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <span className="sr-only">Search library</span>
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 opacity-60" />
          <input
            className="input pl-9"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search title, author or format"
          />
        </label>
        <label className="flex items-center gap-2 text-sm" style={{ color: "var(--muted)" }}>
          Sort
          <select className="input w-40" value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
            <option value="recent">Recently opened</option>
            <option value="title">Title</option>
            <option value="size">Largest first</option>
            <option value="progress">Reading progress</option>
          </select>
        </label>
      </div>

      {visible.length === 0 ? (
        <Card>
          <EmptyState
            icon="🔥"
            title={query ? "No matching documents" : "Your library is empty"}
            hint="Import PDF, EPUB, TXT, Markdown or DOCX. Everything works without an account or AI key."
            action={<ImportButton label="Choose files" />}
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((doc) => (
            <Card key={doc.id} className="flex min-h-[230px] flex-col gap-3 transition hover:border-[var(--accent)]">
              <button className="flex flex-1 gap-3 text-left" onClick={() => void openDocument(doc.id)}>
                <div className="flex h-14 w-11 shrink-0 items-center justify-center rounded bg-[var(--surface-3)] text-counsel-glow">
                  {doc.cover ? <img src={doc.cover} alt="" className="h-full w-full rounded object-cover" /> : <FileText />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="line-clamp-2 font-semibold">{doc.title}</h2>
                    <Badge tone="ember">{doc.format.toUpperCase()}</Badge>
                  </div>
                  <p className="mt-1 truncate text-xs" style={{ color: "var(--muted)" }}>
                    {(doc.metadata.author as string) || doc.sourceName}
                  </p>
                  <p className="mt-2 text-xs" style={{ color: "var(--muted)" }}>
                    {formatBytes(doc.size)} · opened {formatRelative(doc.lastOpenedAt ?? doc.createdAt)}
                  </p>
                </div>
              </button>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs" style={{ color: "var(--muted)" }}>
                  <span>{percentage(doc.progress.percentage)} read</span>
                  <span>{doc.metadata.pageCount ?? doc.pageText?.length ?? 1} pages</span>
                </div>
                <ProgressBar value={doc.progress.percentage} label={`${doc.title} reading progress`} />
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button className="px-2 py-1 text-xs" onClick={() => void openDocument(doc.id)}><BookOpen size={14} /> Read</Button>
                <Button className="px-2 py-1 text-xs" onClick={() => void readAloud(doc)}><Headphones size={14} /> Listen</Button>
                <Button className="px-2 py-1 text-xs" variant="ghost" aria-label={`Export ${doc.title} text`} onClick={() => void exportDocumentText(doc)}><Download size={14} /></Button>
                <Button className="px-2 py-1 text-xs" variant="ghost" aria-label={`Export ${doc.title} notes`} onClick={() => void exportAnnotations(doc)}><FileText size={14} /></Button>
                <Button className="ml-auto px-2 py-1 text-xs" variant="ghost" aria-label={`Move ${doc.title} to trash`} onClick={() => void remove(doc)}><Trash2 size={14} /></Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {trashed.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Trash</h2>
          <p className="text-sm" style={{ color: "var(--muted)" }}>Deleted items remain local until permanently removed.</p>
          <div className="grid gap-2 md:grid-cols-2">
            {trashed.map((doc) => (
              <Card key={doc.id} className="flex items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{doc.title}</div>
                  <div className="text-xs" style={{ color: "var(--muted)" }}>Deleted {formatRelative(doc.deletedAt!)}</div>
                </div>
                <div className="flex gap-1">
                  <Button className="px-2 py-1 text-xs" onClick={() => void restoreDocument(doc.id)}><RotateCcw size={14} /> Restore</Button>
                  <Button className="px-2 py-1 text-xs" variant="danger" onClick={() => setConfirmId(doc.id)}>Delete forever</Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      <ConfirmDialog
        open={Boolean(confirmId)}
        title="Permanently delete?"
        message="This removes the local source file, annotations, notes, flashcards and audio chunks for this document. This cannot be undone."
        confirmLabel="Delete forever"
        danger
        onCancel={() => setConfirmId(null)}
        onConfirm={() => {
          if (confirmId) void permanentlyDeleteDocument(confirmId).then(() => notify("Permanently deleted", "success"));
          setConfirmId(null);
        }}
      />
    </div>
  );
}
