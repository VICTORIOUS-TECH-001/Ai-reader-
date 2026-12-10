import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Download, ExternalLink, Link2, Plus, Search, Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, Spinner } from "@/components/ui";
import { download } from "@/lib/audio/export";
import { getMeta, setMeta } from "@/lib/db/localStore";
import { useApp } from "@/store/appStore";
import type { SourceReference } from "@/types";

const SOURCE_KEY = "research:sources";

interface CrossrefItem {
  DOI?: string;
  title?: string[];
  author?: Array<{ given?: string; family?: string }>;
  URL?: string;
  published?: { "date-parts"?: number[][] };
  abstract?: string;
  "container-title"?: string[];
}

interface OpenAlexItem {
  id?: string;
  doi?: string;
  title?: string;
  publication_year?: number;
  primary_location?: { landing_page_url?: string };
  authorships?: Array<{ author?: { display_name?: string } }>;
  abstract_inverted_index?: Record<string, number[]>;
}

function fromCrossref(item: CrossrefItem): SourceReference {
  const authors = (item.author ?? []).map((author) => [author.given, author.family].filter(Boolean).join(" ")).filter(Boolean);
  const year = item.published?.["date-parts"]?.[0]?.[0];
  return {
    id: `src_${crypto.randomUUID()}`,
    title: item.title?.[0] || "Untitled Crossref work",
    author: authors.join(", "),
    year: year ? String(year) : undefined,
    url: item.URL || (item.DOI ? `https://doi.org/${item.DOI}` : undefined),
    snippet: (item.abstract ?? `${item["container-title"]?.[0] ?? "Crossref record"} ${item.DOI ?? ""}`).replace(/<[^>]+>/g, "").slice(0, 400),
    confidence: 1,
  };
}

function fromOpenAlex(item: OpenAlexItem): SourceReference {
  const words = Object.entries(item.abstract_inverted_index ?? {})
    .flatMap(([word, positions]) => positions.map((position) => ({ word, position })))
    .sort((a, b) => a.position - b.position)
    .map(({ word }) => word)
    .join(" ");
  return {
    id: `src_${crypto.randomUUID()}`,
    title: item.title || "Untitled OpenAlex work",
    author: (item.authorships ?? []).map((entry) => entry.author?.display_name).filter(Boolean).join(", "),
    year: item.publication_year ? String(item.publication_year) : undefined,
    url: item.primary_location?.landing_page_url || item.doi || item.id,
    snippet: words.slice(0, 400) || item.title || "OpenAlex record",
    confidence: 0.8,
  };
}

function parseBibtex(input: string): SourceReference | null {
  const field = (name: string) => input.match(new RegExp(String.raw`${name}\s*=\s*[{"]([^}"]+)[}"]`, "i"))?.[1]?.trim();
  const title = field("title");
  if (!title) return null;
  const author = field("author")?.split(/\s+and\s+/).join(", ");
  return {
    id: `src_${crypto.randomUUID()}`,
    title,
    author,
    year: field("year"),
    url: field("url") || (field("doi") ? `https://doi.org/${field("doi")}` : undefined),
    snippet: `Imported BibTeX record: ${title}`,
    confidence: 0.7,
  };
}

async function fetchJson<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`Lookup returned ${response.status}`);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export function ResearchView() {
  const doc = useApp((state) => state.activeDocument);
  const notify = useApp((state) => state.notify);
  const sources = useLiveQuery(() => getMeta<SourceReference[]>(SOURCE_KEY), [], []);
  const [query, setQuery] = useState("");
  const [passageQuery, setPassageQuery] = useState("");
  const [manual, setManual] = useState("");
  const [results, setResults] = useState<SourceReference[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [coverage, setCoverage] = useState<number | null>(null);

  const passages = useMemo(() => {
    const needle = passageQuery.trim().toLowerCase();
    if (!doc || needle.length < 2) return [];
    const pages = doc.pageText?.length ? doc.pageText : [doc.fullText ?? ""];
    return pages.flatMap((text, index) => {
      const at = text.toLowerCase().indexOf(needle);
      return at >= 0
        ? [{ page: index + 1, snippet: text.slice(Math.max(0, at - 70), at + needle.length + 130).replace(/\s+/g, " ") }]
        : [];
    }).slice(0, 10);
  }, [doc, passageQuery]);

  async function saveSources(next: SourceReference[]) {
    await setMeta(SOURCE_KEY, next);
  }

  async function add(source: SourceReference) {
    const current = sources ?? [];
    await saveSources([...current, source]);
    notify(`Added “${source.title ?? "source"}”`, "success");
  }

  async function remove(id?: string) {
    if (!id) return;
    await saveSources((sources ?? []).filter((source) => source.id !== id));
  }

  async function externalSearch() {
    const clean = query.trim();
    if (!clean) return;
    setBusy(true);
    setError(null);
    setResults([]);
    try {
      const [crossref, openalex] = await Promise.allSettled([
        fetchJson<{ message?: { items?: CrossrefItem[] } }>(
          `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(clean)}&rows=5`,
        ),
        fetchJson<{ results?: OpenAlexItem[] }>(
          `https://api.openalex.org/works?search=${encodeURIComponent(clean)}&per-page=5`,
        ),
      ]);
      const crossrefItems = crossref.status === "fulfilled" ? (crossref.value.message?.items ?? []).map(fromCrossref) : [];
      const openalexItems = openalex.status === "fulfilled" ? (openalex.value.results ?? []).map(fromOpenAlex) : [];
      setResults([...crossrefItems, ...openalexItems]);
      if (!crossrefItems.length && !openalexItems.length) setError("No external records found or both services were unavailable.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  async function importManual() {
    const value = manual.trim();
    if (!value) return;
    setBusy(true);
    setError(null);
    try {
      const doi = value.match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i)?.[0];
      if (doi) {
        const data = await fetchJson<{ message: CrossrefItem }>(`https://api.crossref.org/works/${encodeURIComponent(doi)}`);
        await add(fromCrossref(data.message));
      } else {
        const source = parseBibtex(value) ?? (/^https?:\/\//i.test(value)
          ? { id: `src_${crypto.randomUUID()}`, title: value, url: value, snippet: "Imported URL", confidence: 0.5 }
          : null);
        if (!source) throw new Error("Enter a DOI, URL, or BibTeX record with a title");
        await add(source);
      }
      setManual("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  async function addPassage(page: number, snippet: string) {
    await add({
      id: `src_${crypto.randomUUID()}`,
      documentId: doc?.id,
      title: `${doc?.title ?? "Document"} · p.${page}`,
      page,
      snippet,
      confidence: 1,
    });
  }

  function exportBibliography() {
    const lines = [
      "# Fire Counsel AI Reader bibliography",
      "",
      ...(sources ?? []).map((source, index) => {
        const meta = [source.author, source.year, source.page ? `p.${source.page}` : null].filter(Boolean).join(" · ");
        return `${index + 1}. **${source.title ?? "Untitled"}**${meta ? ` — ${meta}` : ""}${source.url ? ` — ${source.url}` : ""}\n   > ${source.snippet}`;
      }),
    ];
    download(new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" }), "fire-counsel-bibliography.md");
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-counsel-glow">Research desk</p>
        <h1 className="mt-1 text-2xl font-semibold md:text-3xl">Evidence, not invention</h1>
        <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
          External Crossref/OpenAlex records are clearly separate from local document passages. No citation is fabricated.
        </p>
      </header>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="font-semibold">External lookup</h2>
          <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void externalSearch(); }}>
            <label className="flex-1"><span className="sr-only">Search Crossref and OpenAlex</span><input className="input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Title, topic or author" /></label>
            <Button variant="primary" type="submit" disabled={busy || !query.trim()}><Search size={16} /> Search</Button>
          </form>
          {busy && <Spinner label="Searching open scholarly indexes…" />}
          {error && <p className="text-sm text-counsel-bad" role="alert">{error}</p>}
          <div className="max-h-80 space-y-2 overflow-y-auto">
            {results.map((source) => (
              <div key={source.id} className="rounded-lg p-3" style={{ background: "var(--surface-2)" }}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><div className="font-medium">{source.title}</div><div className="text-xs" style={{ color: "var(--muted)" }}>{source.author} {source.year}</div></div>
                  <Button className="px-2 py-1 text-xs" onClick={() => void add(source)}><Plus size={13} /> Add</Button>
                </div>
                <p className="mt-1 line-clamp-2 text-xs" style={{ color: "var(--muted)" }}>{source.snippet}</p>
                {source.url && <a className="mt-1 inline-flex items-center gap-1 text-xs text-counsel-glow" href={source.url} target="_blank" rel="noreferrer">Open <ExternalLink size={11} /></a>}
              </div>
            ))}
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="font-semibold">Import DOI, URL or BibTeX</h2>
          <textarea className="input min-h-28" value={manual} onChange={(event) => setManual(event.target.value)} placeholder="10.1000/example, https://…, or @article{… title = {…}}" />
          <Button onClick={() => void importManual()} disabled={busy || !manual.trim()}><Link2 size={15} /> Import citation</Button>
          <p className="text-xs" style={{ color: "var(--muted)" }}>DOI records are resolved through Crossref. BibTeX parsing covers title, author, year, DOI and URL fields.</p>
        </Card>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="font-semibold">Find document passages</h2>
          <label className="block"><span className="sr-only">Search active document</span><input className="input" value={passageQuery} onChange={(event) => setPassageQuery(event.target.value)} placeholder={doc ? `Search ${doc.title}` : "Open a document first"} disabled={!doc} /></label>
          {passages.length === 0 ? <p className="text-xs" style={{ color: "var(--muted)" }}>{passageQuery.length >= 2 ? "No matching extracted passages." : "Enter at least two characters."}</p> : (
            <div className="space-y-2">
              {passages.map((passage) => (
                <div key={`${passage.page}-${passage.snippet.slice(0, 12)}`} className="rounded-lg p-2 text-sm" style={{ background: "var(--surface-2)" }}>
                  <Badge tone="ember">p.{passage.page}</Badge> <span>“{passage.snippet}”</span>
                  <div className="mt-1"><Button className="px-2 py-1 text-xs" onClick={() => void addPassage(passage.page, passage.snippet)}>Save source card</Button></div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between"><h2 className="font-semibold">Source cards ({sources?.length ?? 0})</h2><Button className="px-2 py-1 text-xs" onClick={exportBibliography} disabled={!sources?.length}><Download size={13} /> Export .md</Button></div>
          {(sources ?? []).length === 0 ? <EmptyState icon="🔎" title="No sources saved" hint="Add an external record, import a citation, or save a local passage." /> : (
            <div className="max-h-80 space-y-2 overflow-y-auto">
              {(sources ?? []).map((source) => (
                <div key={source.id} className="rounded-lg p-3" style={{ background: "var(--surface-2)" }}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><div className="truncate font-medium">{source.title}</div><div className="text-xs" style={{ color: "var(--muted)" }}>{source.author} {source.year} {source.page ? `· p.${source.page}` : ""}</div></div>
                    <div className="flex gap-1"><Badge tone={source.documentId ? "good" : "ember"}>{source.documentId ? "Document" : "External"}</Badge><Button variant="ghost" className="px-1 py-1" aria-label={`Remove ${source.title}`} onClick={() => void remove(source.id)}><Trash2 size={13} /></Button></div>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs" style={{ color: "var(--muted)" }}>{source.snippet}</p>
                </div>
              ))}
            </div>
          )}
          <Button className="text-xs" onClick={() => setCoverage((sources ?? []).filter((source) => source.documentId || source.snippet.length > 40).length)} disabled={!sources?.length}>Check source detail coverage</Button>
          {coverage !== null && <p className="text-xs" style={{ color: "var(--muted)" }}>{coverage} of {sources?.length ?? 0} sources have a document anchor or a substantive snippet.</p>}
        </Card>
      </section>
    </div>
  );
}
