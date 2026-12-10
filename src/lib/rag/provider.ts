import type { AIConfig, AIProvider, ChatOptions, DetailedChatResult } from "@/lib/ai/types";
import type { Citation } from "@/types";
import { generateRag, queryRag } from "./client";
import type { RagScope, RagSource } from "./types";

function mapSourceToCitation(source: RagSource): Citation {
  const citation = source.citation ?? {};
  return {
    page: source.page,
    chapter: source.chapter,
    snippet: source.excerpt.slice(0, 220),
    documentId: source.sourceDocumentId ?? source.documentId,
    title: source.title,
    location: (citation.location as Citation["location"]) ?? undefined,
  };
}

function historyFromMessages(messages: Array<{ role: "system" | "user" | "assistant"; content: string }>) {
  return messages
    .filter((message) => message.role !== "system")
    .slice(-7, -1)
    .map((message) => ({
      role: message.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: message.content.slice(0, 2_000),
    }));
}

export class RagAIProvider implements AIProvider {
  id = "rag" as const;
  mode = "rag" as const;
  isLocal = false;
  label: string;

  constructor(private cfg: AIConfig) {
    this.label = cfg.label || "Neon RAG";
  }

  private get documentIds(): string[] | undefined {
    return this.cfg.documentId ? [this.cfg.documentId] : undefined;
  }

  private get scope(): RagScope {
    return this.cfg.documentId ? "all" : "shared";
  }

  async chatDetailed(messages: Array<{ role: "system" | "user" | "assistant"; content: string }>, opts?: ChatOptions): Promise<DetailedChatResult> {
    const last = [...messages].reverse().find((message) => message.role === "user");
    const query = last?.content?.trim();
    if (!query) throw new Error("Missing question");
    const result = await queryRag(
      {
        query,
        task: opts?.task,
        history: historyFromMessages(messages),
        documentIds: this.documentIds,
        scope: this.scope,
        strict: opts?.documentOnly ?? this.cfg.documentOnly,
      },
      opts?.signal,
    );
    return {
      answer: result.answer,
      citations: result.sources.map(mapSourceToCitation),
    };
  }

  async chat(messages: Array<{ role: "system" | "user" | "assistant"; content: string }>, opts?: ChatOptions): Promise<string> {
    const task = opts?.task ?? "Follow the user's instruction using the indexed passages.";
    const format = /json/i.test(task) ? "json" : "text";
    const result = await generateRag(
      {
        task,
        format,
        documentIds: this.documentIds,
        scope: this.scope,
        strict: opts?.documentOnly ?? this.cfg.documentOnly,
      },
      opts?.signal,
    );
    opts?.onToken?.(result.text);
    return result.text;
  }
}
