import { useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Upload,
  Search,
  Star,
  Trash2,
  FileText,
  BookOpen,
  AlertTriangle,
} from "lucide-react";
import { db } from "@/lib/db/schema";
import { deleteDocument, listCollections, putCollection } from "@/lib/db/localStore";
import { importFile } from "@/lib/importDoc";
import { queryLibrary, type LibraryFilter, type LibrarySort } from "@/lib/readera/features";
import { useApp } from "@/store/appStore";
import { formatBytes, timeAgo } from "@/lib/format";
import { Button, ProgressBar, Spinner } from "@/components/ui";
import type { StoredDocument } from "@/types";

const FILTERS: { key: LibraryFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "reading", label: "Reading" },
  { key: "unread", label: "Unread" },
  { key: "finished", label: "Finished" },
  { key: "favourites", label: "Favourites" },
];

export function LibraryView() {
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const [sort, setSort] = useState<LibrarySort>("added");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const openDocument = useApp((s) => s.openDocument);

  const docs = useLiveQuery(() => db.documents.toArray(), [], [] as StoredDocument[]);
  const collections = useLiveQuery(() => listCollections(), [], [] as any[]);

  const visible = useMemo(
    () => queryLibrary(docs, { filter, sort, search }).filter((d) => d.status !== "error" || true),
    [docs, filter, sort, search],
  );

  async function onFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy(true);
    setError(null);
    setNote(null);
    let imported = 0;
    let dupes = 0;
    for (const file of Array.from(files)) {
      try {
        const res = await importFile(file);
        if (res.duplicate) dupes++;
        else imported++;
      } catch (e) {
        setError((prev) => `${prev ? prev + "\n" : ""}${(e as Error).message}`);
      }
    }
    setNote(`Imported ${imported} document(s)${dupes ? `, ${dupes} duplicate(s) skipped` : ""}.`);
    setBusy(false);
  }

  return (
    <div className="flex flex-col h-full">
      <header className="flex items-center justify-between gap-4 px-6 py-4 border-b border-counsel-line">
        <div>
          <h1 className="text-lg font-semibold">Library</h1>
          <p className="text-xs text-counsel-muted">Your documents stay on this device.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-2.5 text-counsel-muted" />
            <input
              className="input pl-8 w-56"
              placeholder="Search title or author"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Button variant="primary" onClick={() => fileRef.current?.click()}>
            <Upload size={16} /> Import
          </Button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".pdf,.txt,.md"
            className="hidden"
            onChange={(e) => onFiles(e.target.files)}
          />
        </div>
      </header>

      <div className="flex gap-4 flex-1 min-h-0">
        {/* Filters / collections */}
        <div className="w-56 shrink-0 border-r border-counsel-line p-4 space-y-4 overflow-y-auto">
          <div className="space-y-1">
            <div className="label mb-1">Filter</div>
            {FILTERS.map((f) => (
              <div
                key={f.key}
                className={`nav-item ${filter === f.key ? "active" : ""}`}
                onClick={() => setFilter(f.key)}
              >
                {f.label}
              </div>
            ))}
          </div>
          <div className="space-y-1">
            <div className="label mb-1">Sort</div>
            <select className="input" value={sort} onChange={(e) => setSort(e.target.value as LibrarySort)}>
              <option value="added">Date added</option>
              <option value="opened">Last opened</option>
              <option value="title">Title</option>
              <option value="author">Author</option>
              <option value="progress">Progress</option>
            </select>
          </div>
          <div className="space-y-1">
            <div className="label mb-1">Collections</div>
            {collections.length === 0 && <p className="text-xs text-counsel-muted">No collections yet.</p>}
            {collections.map((c: any) => (
              <div key={c.id} className="nav-item" style={{ borderLeft: `3px solid ${c.color}` }}>
                {c.name}
              </div>
            ))}
            <Button
              variant="ghost"
              className="w-full justify-start text-xs"
              onClick={async () => {
                const name = prompt("New collection name");
                if (name) await putCollection({ id: `col_${Date.now()}`, name, color: "#ff6a1a", createdAt: Date.now() });
              }}
            >
              + New collection
            </Button>
          </div>
        </div>

        {/* Document grid */}
        <div className="flex-1 overflow-y-auto p-6">
          {busy && <Spinner label="Importing…" />}
          {error && (
            <div className="mb-4 panel p-3 text-counsel-bad text-sm flex gap-2 items-start">
              <AlertTriangle size={16} className="mt-0.5" />
              <pre className="whitespace-pre-wrap">{error}</pre>
            </div>
          )}
          {note && !busy && <div className="mb-4 chip border-counsel-good/40 text-counsel-good">{note}</div>}

          {visible.length === 0 && !busy && (
            <div className="flex flex-col items-center justify-center h-full text-center gap-3">
              <BookOpen size={40} className="text-counsel-muted" />
              <p className="text-counsel-muted">No documents. Import a PDF, TXT or Markdown file to begin.</p>
              <Button variant="primary" onClick={() => fileRef.current?.click()}>
                <Upload size={16} /> Import
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visible.map((d) => (
              <DocCard
                key={d.id}
                doc={d}
                onOpen={() => openDocument(d.id)}
                onDelete={async () => {
                  if (confirm(`Delete "${d.title}"? This removes the file and its notes.`)) await deleteDocument(d.id);
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function DocCard({ doc, onOpen, onDelete }: { doc: StoredDocument; onOpen: () => void; onDelete: () => void }) {
  const [fav, setFav] = useState(doc.favourite);
  return (
    <div className="card p-4 hover:border-counsel-ember/50 transition group">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <FileText size={18} className="text-counsel-ember shrink-0" />
          <h3 className="font-medium truncate" title={doc.title}>
            {doc.title}
          </h3>
        </div>
        <button
          className="text-counsel-muted hover:text-counsel-glow"
          onClick={() => {
            setFav(!fav);
            void db.documents.update(doc.id, { favourite: !fav });
          }}
          aria-label="Toggle favourite"
        >
          <Star size={16} fill={fav ? "#ff6a1a" : "none"} />
        </button>
      </div>
      <div className="text-xs text-counsel-muted mt-1 flex gap-2 flex-wrap">
        <span className="uppercase">{doc.format}</span>
        <span>·</span>
        <span>{formatBytes(doc.size)}</span>
        {doc.totalPages ? (
          <>
            <span>·</span>
            <span>{doc.totalPages} pp</span>
          </>
        ) : null}
        <span>·</span>
        <span>{timeAgo(doc.addedAt)}</span>
      </div>
      {doc.status === "error" ? (
        <p className="text-xs text-counsel-bad mt-2">Failed to parse this file.</p>
      ) : (
        <div className="mt-3">
          <ProgressBar value={doc.readingProgressPct} />
          <div className="text-[11px] text-counsel-muted mt-1">{doc.readingProgressPct}% read</div>
        </div>
      )}
      <div className="flex items-center justify-between mt-3">
        <Button className="text-xs" onClick={onOpen}>
          <BookOpen size={14} /> Open
        </Button>
        <button className="text-counsel-muted hover:text-counsel-bad" onClick={onDelete} aria-label="Delete">
          <Trash2 size={15} />
        </button>
      </div>
    </div>
  );
}
