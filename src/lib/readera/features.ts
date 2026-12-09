// ReadEra-inspired product logic.
//
// We do NOT copy ReadEra's source, assets or UI. We re-implement the *behaviours*
// a professional offline document reader provides, based on the observable
// feature set of ReadEra and the master engineering prompt (Sections 3 & 28):
//
//   - Library with collections, filters, sorting and duplicate detection
//   - Continue-reading / recent queues
//   - Per-document reading progress and last position
//   - Bookmarks, highlights, notes anchored to text
//   - Reading themes and typography preferences
//
// This module is pure logic (no React, no DOM) so it can be unit-tested.

import type { StoredDocument } from "@/types";

export type LibraryFilter = "all" | "reading" | "finished" | "unread" | "favourites";

export type LibrarySort = "title" | "author" | "added" | "opened" | "progress";

export interface LibraryQuery {
  filter?: LibraryFilter;
  sort?: LibrarySort;
  search?: string;
  collectionId?: string;
}

export function matchesFilter(doc: StoredDocument, filter: LibraryFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "reading":
      return doc.readingProgressPct > 0 && doc.readingProgressPct < 99;
    case "finished":
      return doc.readingProgressPct >= 99;
    case "unread":
      return doc.readingProgressPct <= 0;
    case "favourites":
      return doc.favourite;
  }
}

export function sortDocuments(docs: StoredDocument[], sort: LibrarySort): StoredDocument[] {
  const copy = [...docs];
  switch (sort) {
    case "title":
      return copy.sort((a, b) => a.title.localeCompare(b.title));
    case "author":
      return copy.sort((a, b) => (a.author ?? "").localeCompare(b.author ?? ""));
    case "added":
      return copy.sort((a, b) => b.addedAt - a.addedAt);
    case "opened":
      return copy.sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0));
    case "progress":
      return copy.sort((a, b) => b.readingProgressPct - a.readingProgressPct);
  }
}

export function queryLibrary(docs: StoredDocument[], q: LibraryQuery): StoredDocument[] {
  let out = docs.filter((d) => matchesFilter(d, q.filter ?? "all"));
  if (q.collectionId) out = out.filter((d) => d.collectionIds.includes(q.collectionId!));
  if (q.search) {
    const needle = q.search.toLowerCase();
    out = out.filter(
      (d) =>
        d.title.toLowerCase().includes(needle) ||
        (d.author ?? "").toLowerCase().includes(needle) ||
        d.filename.toLowerCase().includes(needle),
    );
  }
  return sortDocuments(out, q.sort ?? "added");
}

/**
 * Update a document's reading progress while keeping the value monotonic where
 * it makes sense (you cannot un-finish a finished book by scrolling back a bit).
 */
export function computeProgress(
  prev: number,
  page: number,
  totalPages: number,
): number {
  if (!totalPages || totalPages <= 0) return prev;
  const pct = Math.min(100, Math.round((page / totalPages) * 100));
  return Math.max(prev, pct);
}

/** Deterministic duplicate detection key from a content hash. */
export function duplicateKey(hash: string): string {
  return `dup:${hash.slice(0, 16)}`;
}
