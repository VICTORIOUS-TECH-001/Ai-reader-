export interface PlainChunk {
  index: number;
  text: string;
}

/** Paragraph-aware, bounded chunker for text sent to the RAG index.
 * Overlap is intentionally small: it improves recall without duplicating a
 * whole document. Pure function, safe in browser, Worker and Node. */
export function chunkPlainText(source: string, maxChars = 1_200, overlap = 120): PlainChunk[] {
  const clean = source.replace(/\r\n?/g, "\n").trim();
  if (!clean) return [];
  const limit = Math.max(200, Math.min(4_000, Math.floor(maxChars)));
  const tail = Math.max(0, Math.min(300, Math.floor(overlap)));
  const paragraphs = clean
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const out: PlainChunk[] = [];
  let pending = "";

  const flush = () => {
    const text = pending.trim();
    if (text) out.push({ index: out.length, text });
    pending = "";
  };

  for (const paragraph of paragraphs) {
    if (pending && pending.length + paragraph.length + 2 > limit) flush();
    if (paragraph.length <= limit) {
      pending = pending ? `${pending}\n\n${paragraph}` : paragraph;
      continue;
    }
    let rest = paragraph;
    while (rest.length > limit) {
      let cut = rest.lastIndexOf(" ", limit);
      if (cut < Math.floor(limit * 0.6)) cut = limit;
      const piece = rest.slice(0, cut).trim();
      if (pending) flush();
      if (piece) out.push({ index: out.length, text: piece });
      rest = rest.slice(cut).trim();
      if (tail && rest.length > tail) {
        const overlapText = piece.slice(-tail).trim();
        rest = overlapText ? `${overlapText} ${rest}` : rest;
      }
    }
    pending = rest;
  }
  flush();
  return out;
}
