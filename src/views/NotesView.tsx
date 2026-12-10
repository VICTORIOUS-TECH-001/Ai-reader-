import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Download, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { Badge, Button, Card, ConfirmDialog, EmptyState, Modal, Spinner } from "@/components/ui";
import { AIAssistant } from "@/lib/ai/manager";
import { configFromPreferences } from "@/lib/ai/config";
import { exportAnnotations } from "@/lib/audio/export";
import { deleteNote, listDocuments, listNotes, putNote } from "@/lib/db/localStore";
import { session } from "@/lib/docSession";
import { formatRelative } from "@/lib/format";
import { useApp } from "@/store/appStore";
import type { StudyNote } from "@/types";

export function NotesView() {
  const notes = useLiveQuery(() => listNotes(), [], []);
  const documents = useLiveQuery(() => listDocuments(), [], []);
  const doc = useApp((state) => state.activeDocument);
  const preferences = useApp((state) => state.preferences);
  const notify = useApp((state) => state.notify);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [draft, setDraft] = useState<StudyNote | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const assistant = useMemo(() => new AIAssistant(configFromPreferences(preferences)), [preferences]);

  const tags = useMemo(() => [...new Set((notes ?? []).flatMap((note) => note.tags))].sort(), [notes]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (notes ?? [])
      .filter((note) => !tag || note.tags.includes(tag))
      .filter((note) => !needle || note.title.toLowerCase().includes(needle) || note.content.toLowerCase().includes(needle))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [notes, query, tag]);

  async function save() {
    if (!draft?.title.trim()) return;
    await putNote({ ...draft, title: draft.title.trim(), updatedAt: Date.now() });
    setDraft(null);
    notify("Note saved", "success");
  }

  async function generate() {
    if (!doc) {
      notify("Open a document first", "error");
      return;
    }
    setBusy(true);
    try {
      await session.open(doc);
      const chunks = await session.ensureChunks();
      const content = await assistant.generateNotes(chunks);
      const now = Date.now();
      await putNote({
        id: `note_${crypto.randomUUID()}`,
        documentId: doc.id,
        title: `Smart notes · ${doc.title}`,
        content,
        type: "smart",
        tags: ["smart", "grounded"],
        createdAt: now,
        updatedAt: now,
      });
      notify("Grounded smart notes saved", "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-counsel-glow">Smart Notes</p>
          <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Your local knowledge layer</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>Notes stay on this device. Generated notes are derived from exact document excerpts.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => setDraft({ id: `note_${crypto.randomUUID()}`, documentId: doc?.id, title: "", content: "", type: "manual", tags: [], createdAt: Date.now(), updatedAt: Date.now() })}><Plus size={15} /> New note</Button>
          <Button onClick={() => void generate()} disabled={busy}><Sparkles size={15} /> Generate from document</Button>
          <Button onClick={() => void exportAnnotations()}><Download size={15} /> Export all</Button>
        </div>
      </header>

      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="relative flex-1"><span className="sr-only">Search notes</span><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 opacity-60" /><input className="input pl-9" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search notes" /></label>
        <label className="flex items-center gap-2 text-sm"><span className="label">Tag</span><select className="input w-44" value={tag} onChange={(event) => setTag(event.target.value)}><option value="">All tags</option>{tags.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
      </div>

      {busy && <Card><Spinner label="Creating grounded smart notes…" /></Card>}

      {filtered.length === 0 ? (
        <Card><EmptyState icon="🗒️" title="No matching notes" hint="Create a note, save an AI answer, or generate study notes from an open document." /></Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((note) => {
            const documentTitle = (documents ?? []).find((item) => item.id === note.documentId)?.title ?? "General";
            return (
              <Card key={note.id} className="flex min-h-[220px] flex-col gap-3">
                <div className="flex items-start justify-between gap-2"><h2 className="line-clamp-2 font-semibold">{note.title}</h2><Badge tone="ember">{note.type}</Badge></div>
                <p className="line-clamp-6 flex-1 whitespace-pre-wrap text-sm" style={{ color: "var(--muted)" }}>{note.content}</p>
                <div className="flex flex-wrap gap-1">{note.tags.map((value) => <Badge key={value}>{value}</Badge>)}</div>
                {note.sourceQuote && <p className="line-clamp-2 text-xs italic" style={{ color: "var(--muted)" }}>“{note.sourceQuote}”</p>}
                <div className="flex items-center justify-between text-xs" style={{ color: "var(--muted)" }}><span className="truncate">{documentTitle}</span><span>{formatRelative(note.updatedAt)}</span></div>
                <div className="flex gap-2"><Button className="px-2 py-1 text-xs" onClick={() => setDraft(note)}>Edit</Button><Button className="px-2 py-1 text-xs" variant="danger" onClick={() => setDeleteId(note.id)}><Trash2 size={13} /> Delete</Button></div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={draft !== null} title={draft?.title ? "Edit note" : "New note"} onClose={() => setDraft(null)} width="md" footer={<><Button onClick={() => setDraft(null)}>Cancel</Button><Button variant="primary" onClick={() => void save()}>Save</Button></>}>
        <div className="space-y-3">
          <label className="block space-y-1"><span className="label">Title</span><input className="input" value={draft?.title ?? ""} onChange={(event) => setDraft((value) => value ? { ...value, title: event.target.value } : value)} /></label>
          <label className="block space-y-1"><span className="label">Content</span><textarea className="input min-h-56" value={draft?.content ?? ""} onChange={(event) => setDraft((value) => value ? { ...value, content: event.target.value } : value)} /></label>
          <label className="block space-y-1"><span className="label">Tags</span><input className="input" value={draft?.tags.join(", ") ?? ""} onChange={(event) => setDraft((value) => value ? { ...value, tags: event.target.value.split(",").map((item) => item.trim()).filter(Boolean) } : value)} /></label>
          <label className="block space-y-1"><span className="label">Linked document</span><select className="input" value={draft?.documentId ?? ""} onChange={(event) => setDraft((value) => value ? { ...value, documentId: event.target.value || undefined } : value)}><option value="">General note</option>{(documents ?? []).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        </div>
      </Modal>

      <ConfirmDialog open={Boolean(deleteId)} title="Delete note?" message="This note will be soft-deleted locally." confirmLabel="Delete" danger onCancel={() => setDeleteId(null)} onConfirm={() => { if (deleteId) void deleteNote(deleteId); setDeleteId(null); }} />
    </div>
  );
}
