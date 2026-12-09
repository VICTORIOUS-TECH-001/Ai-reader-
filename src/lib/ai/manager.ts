// AI assistant manager: retrieval-grounded Q&A plus study-material generation.
//
// Grounding strategy (provider-neutral):
//   1. Extract & chunk the document once (in the PDF engine).
//   2. For each query, retrieve the top-K chunks by token overlap.
//   3. Inject them as a numbered context block and instruct the model to cite
//      the source passage with [p.N] markers.
//   4. Parse those markers back into structured citations the UI can jump to.

import type { Citation } from "@/types";
import { splitWords } from "@/lib/text/tokenizer";
import { createProvider, readAIConfig } from "./providers";
import type { AIConfig } from "./types";
import type { AIProvider } from "./types";

export interface DocChunk {
  text: string;
  page?: number;
  location?: { page?: number };
}

export interface AskResult {
  answer: string;
  citations: Citation[];
}

export class AIAssistant {
  private provider: AIProvider;
  constructor(cfg: AIConfig = readAIConfig()) {
    this.provider = createProvider(cfg);
  }

  get isEnabled() {
    return !this.provider.disabled;
  }
  get providerLabel() {
    return this.provider.label;
  }

  /** Retrieve the most relevant chunks for a query (token-overlap scoring). */
  retrieve(query: string, chunks: DocChunk[], k = 4): DocChunk[] {
    const q = new Set(splitWords(query.toLowerCase()));
    const scored = chunks.map((c, i) => {
      const words = splitWords(c.text.toLowerCase());
      let score = 0;
      for (const w of words) if (q.has(w)) score++;
      return { i, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored
      .filter((s) => s.score > 0)
      .slice(0, k)
      .map((s) => chunks[s.i]);
  }

  private buildContext(chunks: DocChunk[]): { block: string; order: DocChunk[] } {
    const order = chunks.slice(0, 6);
    const block = order
      .map((c, i) => `[p.${c.page ?? i + 1}] ${c.text}`)
      .join("\n\n");
    return { block, order };
  }

  /** Grounded document Q&A. Returns the answer plus parsed citations. */
  async ask(
    question: string,
    corpus: DocChunk[],
    opts?: { signal?: AbortSignal; onToken?: (t: string) => void },
  ): Promise<AskResult> {
    const ctxChunks = this.retrieve(question, corpus, 6);
    const { block, order } = this.buildContext(ctxChunks);
    if (ctxChunks.length === 0) {
      return {
        answer:
          "I could not find relevant passages in this document. Try rephrasing, or note that this answer is not grounded in the uploaded file.",
        citations: [],
      };
    }
    const system = `You are a precise study assistant grounded ONLY in the user's document.
- Answer using the excerpts below. Do not invent page numbers, cases, statutes or quotations.
- Cite the source after each claim using the marker [p.N] matching the excerpt number.
- If the answer is not in the excerpts, say so explicitly.
- Keep answers clear and well-structured.`;
    const user = `DOCUMENT EXCERPTS:\n${block}\n\nQUESTION: ${question}`;
    const answer = await this.provider.chat(
      [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      opts,
    );
    return { answer, citations: this.parseCitations(answer, order) };
  }

  private parseCitations(answer: string, order: DocChunk[]): Citation[] {
    const cites = new Map<number, Citation>();
    const re = /\[p\.(\d+)\]/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(answer))) {
      const idx = Number(m[1]) - 1;
      const chunk = order[idx];
      if (chunk) {
        cites.set(idx, {
          page: chunk.page,
          snippet: chunk.text.slice(0, 180),
          location: chunk.location,
        });
      }
    }
    return [...cites.values()];
  }

  /** Generate structured study items (flashcards / quizzes) as JSON. */
  async generateJSON<T>(instruction: string, corpus: DocChunk[], signal?: AbortSignal): Promise<T> {
    const ctxChunks = this.retrieve(instruction, corpus, 6);
    const { block } = this.buildContext(ctxChunks);
    const system = `You are a rigorous study-material generator. Output ONLY minified JSON (no markdown fences, no commentary).
Base every item strictly on the provided excerpts. Do not fabricate facts.`;
    const user = `EXCERPTS:\n${block}\n\nTASK: ${instruction}\n\nReturn JSON only.`;
    const raw = await this.provider.chat(
      [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      { signal },
    );
    return this.extractJSON<T>(raw);
  }

  private extractJSON<T>(raw: string): T {
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    const candidate = fenced ? fenced[1] : raw;
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1)) as T;
    }
    return JSON.parse(candidate) as T;
  }
}
