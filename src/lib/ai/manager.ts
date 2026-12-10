// Document-grounded AI manager. Server AI is optional; local extractive study
// tools always work offline. Citations use stable [sN] source IDs, never page
// numbers interpreted as array indexes.
import type { Citation } from "@/types";
import { splitWords } from "@/lib/text/tokenizer";
import { createProvider, readAIConfig } from "./providers";
import { LocalFallbackError, type AIConfig, type AIProvider, type ChatOptions } from "./types";
import {
  localAnswer,
  localFlashcards,
  localNotes,
  localQuiz,
  localSummary,
  type GeneratedFlashcard,
  type GeneratedQuiz,
  type GroundChunk,
} from "./local";

export type DocChunk = GroundChunk;

export interface AskResult {
  answer: string;
  citations: Citation[];
}

function chunkCitation(chunk: DocChunk): Citation {
  return {
    page: chunk.page,
    snippet: chunk.text.slice(0, 220),
    location: chunk.location ?? { page: chunk.page, chapter: chunk.chapter },
  };
}

function labelFor(chunk: DocChunk, index: number): string {
  if (chunk.page) return `p.${chunk.page}`;
  if (chunk.chapter) return chunk.chapter;
  return `section ${index + 1}`;
}

export class AIAssistant {
  private provider: AIProvider;
  private config: AIConfig;

  constructor(cfg: AIConfig = readAIConfig()) {
    this.config = cfg;
    this.provider = createProvider(cfg);
  }

  get isEnabled(): boolean {
    return true;
  }
  get providerLabel(): string {
    return this.provider.label;
  }
  get mode(): AIProvider["mode"] {
    return this.provider.mode;
  }

  retrieve(query: string, chunks: DocChunk[], k = 6): DocChunk[] {
    const q = new Set(splitWords(query.toLowerCase()).filter((word) => word.length > 2));
    if (q.size === 0) return chunks.slice(0, k);
    return chunks
      .map((chunk, index) => {
        const words = splitWords(chunk.text.toLowerCase());
        const score = words.reduce((total, word) => total + (q.has(word) ? 1 : 0), 0);
        return { chunk, index, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, k)
      .map((item) => item.chunk);
  }

  private buildContext(chunks: DocChunk[]): { block: string; order: DocChunk[] } {
    const order = chunks.slice(0, 8);
    const block = order
      .map((chunk, index) => `[s${index + 1}] ${labelFor(chunk, index)}: ${chunk.text.slice(0, 1_500)}`)
      .join("\n\n");
    return { block, order };
  }

  private parseCitations(answer: string, order: DocChunk[]): Citation[] {
    const cites = new Map<number, Citation>();
    const re = /\[s(\d+)\]/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(answer))) {
      const index = Number(match[1]) - 1;
      const chunk = order[index];
      if (chunk) cites.set(index, chunkCitation(chunk));
    }
    return [...cites.values()];
  }

  private async localOrServer(
    task: string,
    chunks: DocChunk[],
    local: () => string,
    opts?: ChatOptions,
  ): Promise<string> {
    if (this.provider.mode === "local") return local();
    const { block } = this.buildContext(chunks);
    try {
      return await this.provider.chat(
        [{ role: "user", content: `${task}\n\nDOCUMENT EXCERPTS:\n${block}` }],
        {
          ...opts,
          context: block,
          documentOnly: this.config.documentOnly,
          task,
        },
      );
    } catch (error) {
      if (this.provider.mode === "rag") throw error;
      if (error instanceof LocalFallbackError || error instanceof TypeError) return local();
      return `${local()}\n\n_Server AI was unavailable: ${error instanceof Error ? error.message : String(error)}. Local document-only tools were used instead._`;
    }
  }

  async ask(question: string, corpus: DocChunk[], opts?: ChatOptions): Promise<AskResult> {
    if (this.provider.chatDetailed) {
      const detail = await this.provider.chatDetailed(
        [{ role: "user", content: `QUESTION: ${question}\n\nUse [sN] citation markers for every grounded claim.` }],
        { ...opts, documentOnly: this.config.documentOnly, task: "Answer the question" },
      );
      return { answer: detail.answer, citations: detail.citations ?? [] };
    }
    const chunks = this.retrieve(question, corpus, 8);
    if (chunks.length === 0) {
      return {
        answer:
          "I could not find relevant passages in this document. Try rephrasing, or import a document with a searchable text layer.",
        citations: [],
      };
    }
    if (this.provider.mode === "local") return localAnswer(question, chunks);
    const { block, order } = this.buildContext(chunks);
    try {
      const answer = await this.provider.chat(
        [{ role: "user", content: `QUESTION: ${question}\n\nUse [sN] citation markers for every grounded claim.` }],
        { ...opts, context: block, documentOnly: this.config.documentOnly, task: "Answer the question" },
      );
      return { answer, citations: this.parseCitations(answer, order) };
    } catch (error) {
      if (this.provider.mode === "rag") throw error;
      const fallback = localAnswer(question, chunks);
      if (error instanceof LocalFallbackError || error instanceof TypeError) return fallback;
      return {
        ...fallback,
        answer: `${fallback.answer}\n\n_Server AI was unavailable (${error instanceof Error ? error.message : String(error)}); this answer uses local extractive tools._`,
      };
    }
  }

  async generateSummary(corpus: DocChunk[], opts?: ChatOptions): Promise<string> {
    const chunks = corpus.slice(0, 12);
    return this.localOrServer(
      "Create a concise, structured summary using only the supplied excerpts. Cite [sN] markers.",
      chunks,
      () => localSummary(chunks),
      opts,
    );
  }

  async generateNotes(corpus: DocChunk[], opts?: ChatOptions): Promise<string> {
    const chunks = corpus.slice(0, 10);
    return this.localOrServer(
      "Create revision notes using only the supplied excerpts. Keep exact source wording separate from explanation.",
      chunks,
      () => localNotes(chunks),
      opts,
    );
  }

  private extractJSON<T>(raw: string): T {
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = (fenced ? fenced[1] : raw).trim();
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("AI response did not contain JSON");
    return JSON.parse(candidate.slice(start, end + 1)) as T;
  }

  private async generateJSON<T>(
    instruction: string,
    corpus: DocChunk[],
    validate: (value: unknown) => T,
    opts?: ChatOptions,
  ): Promise<T> {
    if (this.provider.mode === "local") throw new LocalFallbackError();
    const { block } = this.buildContext(corpus);
    const raw = await this.provider.chat(
      [{ role: "user", content: `${instruction}\n\nReturn minified JSON only.\n\nEXCERPTS:\n${block}` }],
      { ...opts, context: block, documentOnly: true, task: instruction },
    );
    return validate(this.extractJSON<T>(raw));
  }

  async generateFlashcards(corpus: DocChunk[], count = 8): Promise<GeneratedFlashcard[]> {
    try {
      const result = await this.generateJSON<GeneratedFlashcard[] | { cards: GeneratedFlashcard[] }>(
        `Create ${count} source-grounded flashcards. Schema: {"cards":[{"front":"...","back":"...","sourceReference":"...","type":"cloze"}]}. Every answer must appear in an excerpt.`,
        corpus,
        (value) => {
          const cards = Array.isArray(value)
            ? value
            : (value as { cards?: GeneratedFlashcard[] }).cards ?? [];
          if (!Array.isArray(cards)) throw new Error("Invalid flashcard response");
          return cards
            .filter((card) => card?.front && card?.back && card?.sourceReference)
            .slice(0, count);
        },
      );
      return Array.isArray(result) ? result : result.cards;
    } catch (error) {
      if (this.provider.mode === "rag") throw error;
      return localFlashcards(corpus, count);
    }
  }

  async generateQuiz(corpus: DocChunk[], count = 5): Promise<GeneratedQuiz> {
    try {
      return await this.generateJSON<GeneratedQuiz>(
        `Create ${count} source-grounded multiple-choice questions. Schema: {"title":"...","questions":[{"id":"q1","type":"mcq","prompt":"...","options":["..."],"correctAnswer":"...","explanation":"...","sourceReference":"...","sourceSnippet":"..."}]}. Every correct answer must appear verbatim in an excerpt.`,
        corpus,
        (value) => {
          const quiz = value as GeneratedQuiz;
          if (!quiz?.questions || !Array.isArray(quiz.questions)) throw new Error("Invalid quiz response");
          return {
            title: quiz.title || "Document quiz",
            questions: quiz.questions
              .filter((question) => question?.prompt && question?.correctAnswer && Array.isArray(question.options))
              .slice(0, count),
          };
        },
      );
    } catch (error) {
      if (this.provider.mode === "rag") throw error;
      return localQuiz(corpus, count);
    }
  }
}
