import { useMemo, useState, useEffect } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  BookOpen,
  Bookmark,
  CheckCircle,
  Download,
  FileText,
  FolderOpen,
  Headphones,
  Lock,
  Plus,
  RotateCcw,
  Search,
  Star,
  Tag,
  Trash2,
  User,
  Users,
} from "lucide-react";
import { Badge, Button, Card, ConfirmDialog, EmptyState, Modal, ProgressBar, Segmented } from "@/components/ui";
import { ImportButton } from "@/components/ImportButton";
import { exportAnnotations, exportDocumentText } from "@/lib/audio/export";
import {
  addToCollection,
  createCollection,
  getCollection,
  getLibraryStats,
  listCollectionMemberships,
  listCollections,
  listDocuments,
  permanentlyDeleteDocument,
  restoreDocument,
  softDeleteDocument,
  updateDocumentLibraryFields,
} from "@/lib/db/localStore";
import { formatBytes, formatRelative, percentage } from "@/lib/format";
import { useApp } from "@/store/appStore";
import type { StoredDocument, Collection, LibraryStats } from "@/types";

type SortKey = "recent" | "title" | "author" | "size" | "progress";
type FilterKey = "all" | "to-read" | "read" | "favorites";

const COLLECTION_COLORS = [
  "#FB5A17",
  "#FF9E2F",
  "#FFD262",
  "#53D39B",
  "#7AA7FF",
  "#D78BFF",
  "#5fd39a",
  "#ffb347",
];

export function LibraryView() {
  const docs = useLiveQuery(() => listDocuments(true), [], []);
  const collections = useLiveQuery(() => listCollections(), [], []);
  const [stats, setStats] = useState<LibraryStats | null>(null);
  const [sort, setSort] = useState<SortKey>("recent");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [collectionFilter, setCollectionFilter] = useState<string | null>(null);
  const [collectionDocIds, setCollectionDocIds] = useState<Set<string>>(new Set());
  const [collectionFilterTitle, setCollectionFilterTitle] = useState<string>("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [newCollectionOpen, setNewCollectionOpen] = useState(false);
  const [newCollection, setNewCollection] = useState<Partial<Collection>>({
    title: "",
    color: COLLECTION_COLORS[0],
    description: "",
  });
  const [contextCollection, setContextCollection] = useState<string | null>(null);
  const [contextCollectionTitle, setContextCollectionTitle] = useState<string>("");
  const [confirmAddToCollection, setConfirmAddToCollection] = useState<string | null>(null);
  const query = useApp((state) => state.searchQuery);
  const setQuery = useApp((state) => state.setSearchQuery);
  const openDocument = useApp((state) => state.openDocument);
  const setView = useApp((state) => state.setView);
  const notify = useApp((state) => state.notify);
  const readAloud = useApp((state) => state.readAloud);

  const active = useMemo(() => (docs ?? []).filter((doc) => !doc.deletedAt), [docs]);
  const trashed = useMemo(() => (docs ?? []).filter((doc) => doc.deletedAt), [docs]);

  const visible = useMemo(() => {
    let filtered = active;
    const needle = query.trim().toLowerCase();
    if (needle) {
      filtered = filtered.filter(
        (doc) =>
          doc.title.toLowerCase().includes(needle) ||
          (doc.metadata.author as string | undefined)?.toLowerCase().includes(needle) ||
          doc.authors.some((a) => a.toLowerCase().includes(needle)) ||
          doc.series.toLowerCase().includes(needle) ||
          doc.format.includes(needle) ||
          doc.folder?.toLowerCase().includes(needle),
      );
    }
    if (filter === "to-read") filtered = filtered.filter((doc) => doc.toRead);
    if (filter === "read") filtered = filtered.filter((doc) => doc.haveRead);
    if (filter === "favorites") filtered = filtered.filter((doc) => doc.favorites);
    if (collectionFilter) {
      filtered = filtered.filter((doc) => collectionDocIds.has(doc.id));
    }
    return [...filtered].sort((a, b) => {
      if (sort === "title") return a.title.localeCompare(b.title);
      if (sort === "author") {
        const aA = (a.metadata.author as string) || a.authors[0] || "";
        const bB = (b.metadata.author as string) || b.authors[0] || "";
        return aA.localeCompare(bB);
      }
      if (sort === "size") return b.size - a.size;
      if (sort === "progress") return b.progress.percentage - a.progress.percentage;
      return (b.lastOpenedAt ?? b.createdAt) - (a.lastOpenedAt ?? a.createdAt);
    });
  }, [active, filter, collectionFilter, query, sort]);

  const groupedByCollection = useMemo(() => {
    const groups: Record<string, StoredDocument[]> = {};
    for (const doc of visible) {
      if (!doc.collectionIds.length) continue;
      for (const cid of doc.collectionIds) {
        (groups[cid] ?? (groups[cid] = [])).push(doc);
      }
    }
    return groups;
  }, [visible]);

  const groupedByAuthor = useMemo(() => {
    const groups: Record<string, StoredDocument[]> = {};
    for (const doc of visible) {
      const key = (doc.metadata.author as string) || doc.authors[0] || "Unknown author";
      (groups[key] ?? (groups[key] = [])).push(doc);
    }
    return groups;
  }, [visible]);

  const groupedBySeries = useMemo(() => {
    const groups: Record<string, StoredDocument[]> = {};
    for (const doc of visible) {
      if (!doc.series) continue;
      (groups[doc.series] ?? (groups[doc.series] = [])).push(doc);
    }
    return groups;
  }, [visible]);

  const groupedByFormat = useMemo(() => {
    const groups: Record<string, StoredDocument[]> = {};
    for (const doc of visible) {
      (groups[doc.format] ?? (groups[doc.format] = [])).push(doc);
    }
    return groups;
  }, [visible]);

  const groupedByFolder = useMemo(() => {
    const groups: Record<string, StoredDocument[]> = {};
    for (const doc of visible) {
      const key = doc.folder || "No folder";
      (groups[key] ?? (groups[key] = [])).push(doc);
    }
    return groups;
  }, [visible]);

  async function refreshStats() {
    setStats(await getLibraryStats());
  }

  useEffect(() => {
    void refreshStats();
  }, [docs]);

  useEffect(() => {
    if (!collectionFilter) {
      setCollectionDocIds(new Set());
      setCollectionFilterTitle("");
      return;
    }
    listCollectionMemberships(collectionFilter).then((memberships) => {
      setCollectionDocIds(new Set(memberships.map((m) => m.documentId)));
    });
    getCollection(collectionFilter).then((col) => {
      setCollectionFilterTitle(col?.title ?? "");
    });
  }, [collectionFilter]);

  useEffect(() => {
    if (!contextCollection) {
      setContextCollectionTitle("");
      return;
    }
    getCollection(contextCollection).then((col) => {
      setContextCollectionTitle(col?.title ?? "");
    });
  }, [contextCollection]);

  async function remove(doc: StoredDocument) {
    await softDeleteDocument(doc.id);
    notify(`"${doc.title}" moved to trash.`, "info", {
      label: "Undo",
      onClick: () => void restoreDocument(doc.id).then(() => refreshStats()),
    });
  }

  function toggleFavorite(doc: StoredDocument) {
    void updateDocumentLibraryFields(doc, { favorites: !doc.favorites }).then(() => refreshStats());
  }

  function toggleToRead(doc: StoredDocument) {
    void updateDocumentLibraryFields(doc, { toRead: !doc.toRead }).then(() => refreshStats());
  }

  function toggleHaveRead(doc: StoredDocument) {
    void updateDocumentLibraryFields(doc, { haveRead: true }).then(() => refreshStats());
  }

  function showNewCollection() {
    setNewCollection({
      title: "",
      color: COLLECTION_COLORS[collections.length % COLLECTION_COLORS.length],
      description: "",
    });
    setNewCollectionOpen(true);
  }

  async function saveNewCollection() {
    if (!newCollection.title?.trim()) return;
    const collection: Collection = {
      id: `col_${crypto.randomUUID()}`,
      title: newCollection.title?.trim() ?? "",
      color: newCollection.color ?? COLLECTION_COLORS[0],
      description: newCollection.description?.trim() ?? "",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await createCollection(collection);
    setNewCollectionOpen(false);
    await refreshStats();
    notify(`Collection "${collection.title}" created`, "success");
  }

  function openAddToCollectionPicker(doc: StoredDocument) {
    setContextCollection(null);
    setConfirmAddToCollection(doc.id);
  }

  async function confirmAddToCollectionAction(cid: string) {
    setContextCollection(cid);
    setConfirmAddToCollection(null);
    if (confirmAddToCollection) {
      await addToCollection(cid, confirmAddToCollection);
      await refreshStats();
      const col = await getCollection(cid);
      notify(`Added to "${col?.title ?? "..."}"`, "success");
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-counsel-glow">Local library</p>
          <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Your documents</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
            Everything stays on this device. Organize with collections, favorites, to-read, series, authors, folders and trash.
          </p>
        </div>
        <div className="flex gap-2">
          <ImportButton onImported={() => setView("library")} />
          <Button variant="primary" onClick={() => showNewCollection()}>
            <Plus size={15} /> New collection
          </Button>
        </div>
      </header>

      {stats && (
        <div className="flex flex-wrap gap-2 text-xs" style={{ color: "var(--muted)" }}>
          <Badge tone="default">{stats.total} documents</Badge>
          {stats.toRead > 0 && <Badge tone="default">{stats.toRead} to read</Badge>}
          {stats.read > 0 && <Badge tone="default">{stats.read} read</Badge>}
          {stats.favorite > 0 && <Badge tone="default">{stats.favorite} favorites</Badge>}
          {stats.inTrash > 0 && <Badge tone="default">{stats.inTrash} in trash</Badge>}
          {stats.collections > 0 && <Badge tone="default">{stats.collections} collections</Badge>}
          <span className="ml-auto">
            by format:{" "}
            {Object.entries(stats.byFormat)
              .filter(([k]) => k !== "trash")
              .map(([k, v]) => `${k} ${v}`)
              .join(", ")}
          </span>
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <span className="sr-only">Search library</span>
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 opacity-60"
          />
          <input
            className="input pl-9"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Title, author, series, folder, format"
          />
        </label>
        <label className="flex items-center gap-2 text-sm" style={{ color: "var(--muted)" }}>
          Filter
          <Segmented
            label="Filter"
            value={filter}
            onChange={(value) => setFilter(value as FilterKey)}
            options={[
              { value: "all", label: "All" },
              { value: "to-read", label: "To read" },
              { value: "read", label: "Read" },
              { value: "favorites", label: "Favorites" },
            ]}
          />
        </label>
        <label className="flex items-center gap-2 text-sm" style={{ color: "var(--muted)" }}>
          Sort
          <select
            className="input w-40"
            value={sort}
            onChange={(event) => setSort(event.target.value as SortKey)}
          >
            <option value="recent">Recently opened</option>
            <option value="title">Title</option>
            <option value="author">Author</option>
            <option value="size">Largest first</option>
            <option value="progress">Reading progress</option>
          </select>
        </label>
      </div>

      <div className="flex gap-6">
        <aside className="w-56 shrink-0 flex flex-col gap-2">
          <Button
            variant="ghost"
            className="w-full justify-start text-xs"
            onClick={() => setCollectionFilter(null)}
          >
            {collectionFilter ? (
              <>
                <Lock size={13} className="mr-1" />
                Collections
              </>
            ) : (
              <>
                <BookOpen size={13} className="mr-1" />
                All documents
              </>
            )}
          </Button>
          <div className="flex flex-col gap-1">
            <Button
              variant="ghost"
              className="w-full justify-between text-xs"
              onClick={() => setFilter("favorites")}
            >
              <span>
                <Star size={12} className="mr-1 inline" />
                Favorites
              </span>
              <Badge tone="default">{active.filter((d) => d.favorites).length}</Badge>
            </Button>
            <Button
              variant="ghost"
              className="w-full justify-between text-xs"
              onClick={() => setFilter("to-read")}
            >
              <span>
                <Bookmark size={12} className="mr-1 inline" />
                To read
              </span>
              <Badge tone="default">{active.filter((d) => d.toRead).length}</Badge>
            </Button>
            <Button
              variant="ghost"
              className="w-full justify-between text-xs"
              onClick={() => setFilter("read")}
            >
              <span>
                <CheckCircle size={12} className="mr-1 inline" />
                Read
              </span>
              <Badge tone="default">{active.filter((d) => d.haveRead).length}</Badge>
            </Button>
          </div>
          <div className="border-t pt-2">
            <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
              Collections
            </div>
            <div className="mt-1 flex flex-col gap-1">
              {collections.map((collection) => {
                const docCount = (groupedByCollection[collection.id] ?? []).length;
                return (
                  <button
                    key={collection.id}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-[var(--surface-3)] group"
                    onClick={() =>
                      setCollectionFilter(collectionFilter === collection.id ? null : collection.id)
                    }
                  >
                    <span
                      className="h-3 w-3 rounded-full shrink-0"
                      style={{ background: collection.color }}
                    />
                    <span className="truncate flex-1 min-w-0">{collection.title}</span>
                    <Badge tone="default">{docCount}</Badge>
                  </button>
                );
              })}
              <button
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-counsel-glow hover:bg-[var(--surface-3)]"
                onClick={showNewCollection}
              >
                <Plus size={14} />
                New collection
              </button>
            </div>
          </div>
          {collectionFilter && (
            <div className="border-t pt-2">
              <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
                {collectionFilterTitle || "Collection"}
              </div>
              <div className="mt-1 flex flex-col gap-1">
                <Button
                  variant="ghost"
                  className="w-full justify-between text-xs"
                  onClick={() => setCollectionFilter(null)}
                >
                  <span>
                    <FolderOpen size={12} className="mr-1 inline" />
                    Documents
                  </span>
                  <Badge tone="default">{(groupedByCollection[collectionFilter] ?? []).length}</Badge>
                </Button>
                <Button
                  variant="ghost"
                  className="w-full justify-between text-xs"
                  onClick={() => setCollectionFilter(null)}
                >
                  <span>
                    <Users size={12} className="mr-1 inline" />
                    by author
                  </span>
                  <Badge tone="default">{Object.keys(groupedByAuthor).length}</Badge>
                </Button>
                <Button
                  variant="ghost"
                  className="w-full justify-between text-xs"
                  onClick={() => setCollectionFilter(null)}
                >
                  <span>
                    <Tag size={12} className="mr-1 inline" />
                    by series
                  </span>
                  <Badge tone="default">{Object.keys(groupedBySeries).length}</Badge>
                </Button>
                <Button
                  variant="ghost"
                  className="w-full justify-between text-xs"
                  onClick={() => setCollectionFilter(null)}
                >
                  <span>
                    <Tag size={12} className="mr-1 inline" />
                    by format
                  </span>
                  <Badge tone="default">{Object.keys(groupedByFormat).length}</Badge>
                </Button>
                <Button
                  variant="ghost"
                  className="w-full justify-between text-xs"
                  onClick={() => setCollectionFilter(null)}
                >
                  <span>
                    <FolderOpen size={12} className="mr-1 inline" />
                    by folder
                  </span>
                  <Badge tone="default">{Object.keys(groupedByFolder).length}</Badge>
                </Button>
              </div>
            </div>
          )}
        </aside>

        <div className="flex-1 min-w-0">
          {visible.length === 0 ? (
            <Card>
              <EmptyState
                icon="🔥"
                title={query ? "No matching documents" : "Your library is empty"}
                hint="Import PDF, EPUB, TXT, Markdown or DOCX. Everything works without an account or AI key."
                action={<ImportButton label="Choose files" />}
              />
            </Card>
          ) : collectionFilter ? (
            <div className="space-y-3">
              {(groupedByCollection[collectionFilter] ?? []).map((doc) => (
                <CollectionDocumentCard
                  key={doc.id}
                  doc={doc}
                  onToggleFavorite={toggleFavorite}
                  onToggleToRead={toggleToRead}
                  onToggleHaveRead={toggleHaveRead}
                  onAddToCollection={openAddToCollectionPicker}
                  activeCollection={collectionFilter}
                  openDocument={openDocument}
                />
              ))}
            </div>
          ) : (
            <div className="space-y-6">
              {Object.keys(groupedByAuthor).length > 1 && (
                <section className="space-y-2">
                  <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
                    By author
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                    {Object.entries(groupedByAuthor).map(([author, docs2]) => (
                      <Card key={author} className="flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <User size={14} className="text-counsel-glow" />
                          <span className="truncate font-medium">{author}</span>
                          <Badge tone="default">{docs2.length}</Badge>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {docs2.slice(0, 4).map((doc) => (
                            <span key={doc.id} className="text-xs" style={{ color: "var(--muted)" }}>
                              {doc.title}
                            </span>
                          ))}
                          {docs2.length > 4 && (
                            <span className="text-xs" style={{ color: "var(--muted)" }}>
                              +{docs2.length - 4} more
                            </span>
                          )}
                        </div>
                      </Card>
                    ))}
                  </div>
                </section>
              )}
              {Object.keys(groupedBySeries).length > 1 && (
                <section className="space-y-2">
                  <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
                    By series
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                    {Object.entries(groupedBySeries).map(([series, docs2]) => (
                      <Card key={series} className="flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <Tag size={14} className="text-counsel-glow" />
                          <span className="truncate font-medium">{series}</span>
                          <Badge tone="default">{docs2.length}</Badge>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {docs2.map((doc) => (
                            <span key={doc.id} className="text-xs" style={{ color: "var(--muted)" }}>
                              {doc.title}
                            </span>
                          ))}
                        </div>
                      </Card>
                    ))}
                  </div>
                </section>
              )}
              {Object.keys(groupedByFormat).length > 1 && (
                <section className="space-y-2">
                  <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
                    By format
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                    {Object.entries(groupedByFormat).map(([format, docs2]) => (
                      <Card key={format} className="flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <FileText size={14} className="text-counsel-glow" />
                          <span className="uppercase font-medium">{format}</span>
                          <Badge tone="default">{docs2.length}</Badge>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {docs2.slice(0, 4).map((doc) => (
                            <span key={doc.id} className="text-xs" style={{ color: "var(--muted)" }}>
                              {doc.title}
                            </span>
                          ))}
                          {docs2.length > 4 && (
                            <span className="text-xs" style={{ color: "var(--muted)" }}>
                              +{docs2.length - 4} more
                            </span>
                          )}
                        </div>
                      </Card>
                    ))}
                  </div>
                </section>
              )}
              {Object.keys(groupedByFolder).length > 1 && (
                <section className="space-y-2">
                  <h2 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
                    By folder
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                    {Object.entries(groupedByFolder).map(([folder, docs2]) => (
                      <Card key={folder} className="flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <FolderOpen size={14} className="text-counsel-glow" />
                          <span className="truncate font-medium">{folder}</span>
                          <Badge tone="default">{docs2.length}</Badge>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {docs2.slice(0, 4).map((doc) => (
                            <span key={doc.id} className="text-xs" style={{ color: "var(--muted)" }}>
                              {doc.title}
                            </span>
                          ))}
                          {docs2.length > 4 && (
                            <span className="text-xs" style={{ color: "var(--muted)" }}>
                              +{docs2.length - 4} more
                            </span>
                          )}
                        </div>
                      </Card>
                    ))}
                  </div>
                </section>
              )}
              {Object.keys(groupedByAuthor).length <= 1 &&
                Object.keys(groupedBySeries).length <= 1 &&
                Object.keys(groupedByFormat).length <= 1 &&
                Object.keys(groupedByFolder).length <= 1 && (
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {visible.map((doc) => (
                      <LibraryDocumentCard
                        key={doc.id}
                        doc={doc}
                        onRemove={remove}
                        onToggleFavorite={toggleFavorite}
                        onToggleToRead={toggleToRead}
                        onToggleHaveRead={toggleHaveRead}
                        onAddToCollection={openAddToCollectionPicker}
                        openDocument={openDocument}
                        readAloud={readAloud}
                      />
                    ))}
                  </div>
                )}
            </div>
          )}
        </div>
      </div>

      {trashed.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Trash</h2>
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            Deleted items remain local until permanently removed.
          </p>
          <div className="grid gap-2 md:grid-cols-2">
            {trashed.map((doc) => (
              <Card key={doc.id} className="flex items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <div className="truncate font-medium">{doc.title}</div>
                  <div className="text-xs" style={{ color: "var(--muted)" }}>
                    Deleted {formatRelative(doc.deletedAt!)}
                  </div>
                </div>
                <div className="flex gap-1">
                  <Button
                    className="px-2 py-1 text-xs"
                    onClick={() =>
                      void restoreDocument(doc.id).then(() => refreshStats())
                    }
                  >
                    <RotateCcw size={14} />
                    Restore
                  </Button>
                  <Button
                    className="px-2 py-1 text-xs"
                    variant="danger"
                    onClick={() => setConfirmId(doc.id)}
                  >
                    Delete forever
                  </Button>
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
          if (confirmId) void permanentlyDeleteDocument(confirmId).then(() => refreshStats());
          setConfirmId(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(contextCollection)}
        title="Add to collection"
        message={`Add selected document to "${contextCollectionTitle}"?`}
        confirmLabel="Add"
        onCancel={() => setContextCollection(null)}
        onConfirm={() => {
          if (contextCollection) void confirmAddToCollectionAction(contextCollection);
        }}
      />

      <Modal
        open={newCollectionOpen}
        title="New collection"
        onClose={() => setNewCollectionOpen(false)}
        width="sm"
        footer={
          <>
            <Button onClick={() => setNewCollectionOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => void saveNewCollection()}>
              Create
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            Collections help you group related documents. A collection is local to this device.
          </p>
          <label className="block space-y-1">
            <span className="label">Name</span>
            <input
              className="input"
              value={newCollection.title ?? ""}
              onChange={(event) =>
                setNewCollection((c) => ({ ...c, title: event.target.value }))
              }
              placeholder="e.g. Current reads"
              autoFocus
            />
          </label>
          <label className="block space-y-1">
            <span className="label">Color</span>
            <div className="flex gap-2 flex-wrap">
              {COLLECTION_COLORS.map((color) => (
                <button
                  key={color}
                  className="h-8 w-8 rounded-full border"
                  style={{
                    background: color,
                    outline: newCollection.color === color ? "2px solid var(--text)" : "none",
                  }}
                  onClick={() => setNewCollection((c) => ({ ...c, color }))}
                />
              ))}
            </div>
          </label>
          <label className="block space-y-1">
            <span className="label">Description</span>
            <textarea
              className="input min-h-20"
              value={newCollection.description ?? ""}
              onChange={(event) =>
                setNewCollection((c) => ({ ...c, description: event.target.value }))
              }
              placeholder="Optional"
            />
          </label>
        </div>
      </Modal>
    </div>
  );
}

function LibraryDocumentCard({
  doc,
  onRemove,
  onToggleFavorite,
  onToggleToRead,
  onToggleHaveRead,
  onAddToCollection,
  openDocument,
  readAloud,
}: {
  doc: StoredDocument;
  onRemove: (doc: StoredDocument) => void;
  onToggleFavorite: (doc: StoredDocument) => void;
  onToggleToRead: (doc: StoredDocument) => void;
  onToggleHaveRead: (doc: StoredDocument) => void;
  onAddToCollection: (doc: StoredDocument) => void;
  openDocument: (id: string) => Promise<void>;
  readAloud: (doc: StoredDocument) => Promise<void>;
}) {
  return (
    <Card className="flex min-h-[230px] flex-col gap-3 transition hover:border-[var(--accent)]">
      <button
        className="flex flex-1 gap-3 text-left"
        onClick={() => void openDocument(doc.id)}
      >
        <div className="flex h-14 w-11 shrink-0 items-center justify-center rounded bg-[var(--surface-3)] text-counsel-glow">
          {doc.cover ? (
            <img src={doc.cover} alt="" className="h-full w-full rounded object-cover" />
          ) : (
            <FileText />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h2 className="line-clamp-2 font-semibold">{doc.title}</h2>
            <Badge tone="ember">{doc.format.toUpperCase()}</Badge>
          </div>
          <p className="mt-1 truncate text-xs" style={{ color: "var(--muted)" }}>
            {doc.authors.join(", ") || (doc.metadata.author as string) || doc.sourceName}
          </p>
          {doc.series && (
            <p className="mt-1 truncate text-xs" style={{ color: "var(--muted)" }}>
              Series: {doc.series}
              {doc.seriesIndex ? ` #${doc.seriesIndex}` : ""}
            </p>
          )}
          {doc.folder && (
            <p className="mt-1 truncate text-xs" style={{ color: "var(--muted)" }}>
              Folder: {doc.folder}
            </p>
          )}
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
        <Button className="px-2 py-1 text-xs" onClick={() => void openDocument(doc.id)}>
          <BookOpen size={14} />
          Read
        </Button>
        <Button
          className="px-2 py-1 text-xs"
          onClick={() => {
            onToggleToRead(doc);
            onToggleHaveRead(doc);
          }}
        >
          <Bookmark size={14} className="mr-1" />
          {doc.haveRead ? "Read" : doc.toRead ? "To read" : "Mark to read"}
        </Button>
        <Button className="px-2 py-1 text-xs" onClick={() => void onToggleFavorite(doc)}>
          <Star size={14} className="mr-1" />
          {doc.favorites ? "Favorited" : "Favorite"}
        </Button>
        <Button className="px-2 py-1 text-xs" onClick={() => void readAloud(doc)}>
          <Headphones size={14} />
          Listen
        </Button>
        <Button className="px-2 py-1 text-xs" variant="ghost" onClick={() => onAddToCollection(doc)}>
          <FolderOpen size={14} />
          Collections
        </Button>
        <Button
          className="px-2 py-1 text-xs"
          variant="ghost"
          aria-label={`Export ${doc.title} text`}
          onClick={() => void exportDocumentText(doc)}
        >
          <Download size={14} />
        </Button>
        <Button
          className="px-2 py-1 text-xs"
          variant="ghost"
          aria-label={`Export ${doc.title} notes`}
          onClick={() => void exportAnnotations(doc)}
        >
          <FileText size={14} />
        </Button>
        <Button
          className="ml-auto px-2 py-1 text-xs"
          variant="ghost"
          aria-label={`Move ${doc.title} to trash`}
          onClick={() => void onRemove(doc)}
        >
          <Trash2 size={14} />
        </Button>
      </div>
    </Card>
  );
}

function CollectionDocumentCard({
  doc,
  onToggleFavorite,
  onToggleToRead,
  onToggleHaveRead,
  onAddToCollection,
  activeCollection,
  openDocument,
}: {
  doc: StoredDocument;
  onToggleFavorite: (doc: StoredDocument) => void;
  onToggleToRead: (doc: StoredDocument) => void;
  onToggleHaveRead: (doc: StoredDocument) => void;
  onAddToCollection: (doc: StoredDocument) => void;
  activeCollection: string;
  openDocument: (id: string) => Promise<void>;
}) {
  return (
    <Card className="flex min-h-[200px] flex-col gap-3 transition hover:border-[var(--accent)]">
      <button
        className="flex flex-1 gap-3 text-left"
        onClick={() => void openDocument(doc.id)}
      >
        <div className="flex h-12 w-9 shrink-0 items-center justify-center rounded bg-[var(--surface-3)] text-counsel-glow">
          {doc.cover ? (
            <img src={doc.cover} alt="" className="h-full w-full rounded object-cover" />
          ) : (
            <FileText size={16} />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="line-clamp-2 font-semibold">{doc.title}</h3>
            <Badge tone="ember">{doc.format.toUpperCase()}</Badge>
          </div>
          <p className="mt-1 truncate text-xs" style={{ color: "var(--muted)" }}>
            {doc.authors.join(", ") || (doc.metadata.author as string) || doc.sourceName}
          </p>
          {doc.series && (
            <p className="mt-1 truncate text-xs" style={{ color: "var(--muted)" }}>
              {doc.series}
            </p>
          )}
        </div>
      </button>
      <div className="flex flex-wrap gap-1.5">
        <Button className="px-2 py-1 text-xs" onClick={() => void openDocument(doc.id)}>
          <BookOpen size={13} />
          Read
        </Button>
        <Button
          className="px-2 py-1 text-xs"
          onClick={() => {
            onToggleToRead(doc);
            onToggleHaveRead(doc);
          }}
        >
          <Bookmark size={13} className="mr-1" />
          {doc.haveRead ? "Read" : doc.toRead ? "To read" : "Mark to read"}
        </Button>
        <Button className="px-2 py-1 text-xs" onClick={() => void onToggleFavorite(doc)}>
          <Star size={13} className="mr-1" />
          {doc.favorites ? "Favorited" : "Favorite"}
        </Button>
        <Button className="px-2 py-1 text-xs" variant="ghost" onClick={() => onAddToCollection(doc)}>
          <FolderOpen size={13} className="mr-1" />
          {activeCollection ? "Remove from collection" : "Add to collection"}
        </Button>
      </div>
    </Card>
  );
}
