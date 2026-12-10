import { DEFAULT_SYSTEM_PROMPT } from "./settings";
import type { RagSettings, RagSource } from "./types";

export function buildRagSystemPrompt(settings: RagSettings, strict = true): string {
  const base = settings.systemPrompt.trim() || DEFAULT_SYSTEM_PROMPT;
  const grounding = strict
    ? `Use ONLY the supplied document excerpts. Never answer from general knowledge. If the excerpts are insufficient, say so explicitly.`
    : `Clearly separate document-grounded claims from general knowledge. Never present general knowledge as document evidence.`;
  return `${base}\n\n${grounding}\n- Cite every document-grounded claim with [sN], where N is the excerpt number.\n- Keep [sN] markers exactly as given; do not renumber or invent sources.\n- Do not invent page numbers, cases, statutes, quotations, or bibliographic details.\n- Keep the answer clear and structured.`;
}

function sourceLine(source: RagSource, index: number): string {
  const label = source.page ? `p.${source.page}` : source.chapter ?? source.title;
  return `[s${index + 1}] ${source.title} · ${label}: ${source.excerpt.slice(0, 1_500)}`;
}

export function selectSources(sources: RagSource[], maxChars: number): RagSource[] {
  const limit = Math.max(500, Math.min(24_000, Math.floor(maxChars)));
  const used: RagSource[] = [];
  let total = 0;
  for (const source of sources) {
    const line = sourceLine(source, used.length);
    if (used.length > 0 && total + line.length + 2 > limit) break;
    used.push(source);
    total += line.length + 2;
  }
  return used;
}

export function buildRagUserPrompt(
  query: string,
  sources: RagSource[],
  maxChars: number,
): { prompt: string; used: RagSource[] } {
  const used = selectSources(sources, maxChars);
  if (used.length === 0) {
    return {
      prompt: `QUESTION: ${query}\n\nNO RELEVANT SOURCES WERE FOUND. State that the indexed passages do not support an answer; do not use outside knowledge.`,
      used,
    };
  }
  const block = used.map((source, index) => sourceLine(source, index)).join("\n\n");
  return {
    prompt: `DOCUMENT EXCERPTS:\n${block}\n\nQUESTION: ${query}\n\nUse [sN] citation markers for every grounded claim.`,
    used,
  };
}

export function buildGeneratePrompt(
  task: string,
  sources: RagSource[],
  maxChars: number,
  format: "text" | "json" = "text",
): { prompt: string; used: RagSource[] } {
  const used = selectSources(sources, maxChars);
  if (used.length === 0) {
    return {
      prompt: `TASK: ${task}\n\nNO RELEVANT SOURCES WERE FOUND. Return a clear message that the indexed passages do not support this task.`,
      used,
    };
  }
  const block = used.map((source, index) => sourceLine(source, index)).join("\n\n");
  const formatLine = format === "json"
    ? "Return minified JSON only. No Markdown fences, no commentary."
    : "Use [sN] citation markers for every grounded claim.";
  return {
    prompt: `TASK: ${task}\n\nDOCUMENT EXCERPTS:\n${block}\n\n${formatLine}`,
    used,
  };
}
