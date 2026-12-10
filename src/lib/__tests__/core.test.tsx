import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { App } from "@/App";
import { AIAssistant } from "@/lib/ai/manager";
import { encodeWav } from "@/lib/audio/wav";
import { clearAllData, getBinaryAsset, listDocuments } from "@/lib/db/localStore";
import { session } from "@/lib/docSession";
import { fnv1a, sha256 } from "@/lib/hash";
import { DuplicateDocumentError, importDocument } from "@/lib/importDoc";
import { newCard, schedule } from "@/lib/srs/fsrs";
import { chunkText } from "@/lib/text/chunker";
import { repairLineWraps, splitSentences, tokenize } from "@/lib/text/tokenizer";
import type { DocChunk } from "@/lib/ai/manager";

const SAMPLE = [
  "Fire Counsel AI Reader keeps documents on this device. Every extracted passage can be cited by page number.",
  "The narration queue stores chunk hashes and retry counts. A paused job resumes from its saved cursor without regenerating completed chunks.",
  "Spaced repetition uses a local scheduler. Reviews continue to work when the network is unavailable and no AI provider is configured.",
].join("\n\n");

beforeEach(async () => {
  session.close();
  await clearAllData();
});

afterEach(() => {
  cleanup();
});

describe("text and narration primitives", () => {
  it("repairs hyphenated line wraps without joining paragraph breaks", () => {
    expect(repairLineWraps("a split-\nsentence.\n\nNext para")).toContain("a splitsentence.");
    expect(repairLineWraps("a split-\nsentence.\n\nNext para")).toContain("\n\nNext para");
    expect(repairLineWraps("a split\nsentence.\n\nNext para")).toContain("a split sentence.");
  });

  it("does not split common abbreviations", () => {
    expect(splitSentences("Dr. Smith arrived. He left.")).toEqual(["Dr. Smith arrived.", "He left."]);
  });

  it("tokenizes words with ORP metadata and punctuation pauses", () => {
    const tokens = tokenize("Read, then remember.");
    expect(tokens.map((token) => token.text)).toEqual(["Read,", "then", "remember."]);
    expect(tokens[0].pause).toBeGreaterThan(1);
    expect(tokens[1].orp).toBeGreaterThanOrEqual(1);
  });

  it("creates bounded, deterministic narration chunks with hashes", () => {
    const chunks = chunkText(SAMPLE);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.text.length > 0 && chunk.text.length <= 280)).toBe(true);
    expect(chunks[0].text.length).toBeLessThanOrEqual(100);
    expect(chunks[0].hash).toBe(fnv1a(chunks[0].text));
    expect(chunkText(SAMPLE).map((chunk) => chunk.hash)).toEqual(chunks.map((chunk) => chunk.hash));
  });

  it("hashes bytes with SHA-256", async () => {
    await expect(sha256("fire counsel")).resolves.toMatch(/^[a-f0-9]{64}$/);
    await expect(sha256("fire counsel")).resolves.toBe(await sha256("fire counsel"));
  });
});

describe("scheduling and audio encoding", () => {
  it("schedules a card into the future using ts-fsrs", () => {
    const start = new Date("2026-01-01T00:00:00Z");
    const card = schedule(newCard(start), "good", start);
    expect(card.due.getTime()).toBeGreaterThan(start.getTime());
    expect(card.reps).toBeGreaterThan(0);
  });

  it("writes a valid 16-bit PCM WAV header for mono audio", async () => {
    const buffer = {
      numberOfChannels: 1,
      length: 8,
      sampleRate: 24000,
      getChannelData: () => new Float32Array(8),
    } as unknown as AudioBuffer;
    const blob = encodeWav(buffer);
    expect(blob.type).toBe("audio/wav");
    expect(blob.size).toBe(44 + 8 * 2);
    const header = new DataView(await blob.slice(0, 44).arrayBuffer());
    expect(String.fromCharCode(...new Uint8Array(header.buffer.slice(0, 4)))).toBe("RIFF");
    expect(header.getUint32(24, true)).toBe(24000);
    expect(header.getUint16(22, true)).toBe(1);
  });
});

describe("local-first document import", () => {
  it("imports TXT/MD with chunks, full text, and binary source in IndexedDB", async () => {
    const file = new File([SAMPLE], "study-notes.txt", { type: "text/plain" });
    const result = await importDocument(file);
    expect(result.document.format).toBe("txt");
    expect(result.document.fullText).toContain("Fire Counsel AI Reader");
    expect(result.document.chunks?.length).toBeGreaterThan(0);
    expect((await getBinaryAsset(result.document.id))?.size).toBeGreaterThan(0);

    const opened = await session.open(result.document.id);
    expect(await session.ensureFullText()).toContain("narration queue");
    expect((await session.ensureChunks()).length).toBeGreaterThan(0);
    expect(opened.status).toBe("ready");
  });

  it("offers replace / keep-both for identical content", async () => {
    const first = await importDocument(new File([SAMPLE], "a.txt", { type: "text/plain" }));
    await expect(importDocument(new File([SAMPLE], "b.txt", { type: "text/plain" }))).rejects.toBeInstanceOf(DuplicateDocumentError);
    const kept = await importDocument(new File([SAMPLE], "b.txt", { type: "text/plain" }), { duplicateAction: "keep-both" });
    expect(kept.document.id).not.toBe(first.document.id);
    expect((await listDocuments()).length).toBe(2);
    const replaced = await importDocument(new File([SAMPLE], "c.txt", { type: "text/plain" }), { duplicateAction: "replace", replaceId: first.document.id });
    expect(replaced.document.id).toBe(first.document.id);
  });
});

describe("grounded local AI", () => {
  const chunks: DocChunk[] = [
    { text: "The Act was adopted in 1999 and applies to local courts.", page: 12, location: { page: 12 } },
    { text: "Section four creates a review board with three members.", page: 13, location: { page: 13 } },
  ];

  it("returns extractive answers with stable [sN] citations, not page-as-index", async () => {
    const assistant = new AIAssistant({ mode: "local", endpoint: "/api", documentOnly: true, label: "Local" });
    const result = await assistant.ask("When was the Act adopted?", chunks);
    expect(result.answer).toContain("[s1]");
    expect(result.answer).toContain("p.12");
    expect(result.citations[0]?.page).toBe(12);
  });

  it("generates a quiz with source snippets", async () => {
    const assistant = new AIAssistant({ mode: "local", endpoint: "/api", documentOnly: true, label: "Local" });
    const quiz = await assistant.generateQuiz([...chunks, ...chunks, ...chunks], 2);
    expect(quiz.questions.length).toBeGreaterThan(0);
    expect(quiz.questions[0]?.sourceSnippet.length).toBeGreaterThan(10);
  });
});

describe("application shell", () => {
  it("renders the Fire Counsel dashboard with working navigation", async () => {
    render(<App />);
    expect(await screen.findByText(/Read deeply/)).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: /main navigation/i })).toBeInTheDocument();
    expect(screen.getAllByLabelText(/Import document/i).length).toBeGreaterThan(0);
  });
});
