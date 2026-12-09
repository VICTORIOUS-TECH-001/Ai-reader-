import { describe, it, expect } from "vitest";
import { buildNarrationChunks, normalizeForSpeech } from "@/lib/text/chunker";
import { splitSentences, repairLineWraps } from "@/lib/text/tokenizer";
import { encodeWav } from "@/lib/audio/wav";
import { createCard, reviewCard, isDue } from "@/lib/srs/fsrs";
import { sha256Hex } from "@/lib/text/hash";

describe("text tokenizer", () => {
  it("splits sentences and preserves content", () => {
    const s = splitSentences("Hello world. This is a test! Or is it?");
    expect(s.length).toBe(3);
    expect(s.join(" ")).toContain("Hello world");
  });

  it("repairs broken line wraps without changing meaning", () => {
    const fixed = repairLineWraps("The quick brown\nfox jumps over\nthe lazy dog.");
    expect(fixed).not.toContain("\n");
    expect(fixed).toContain("fox jumps over");
  });
});

describe("narration chunker", () => {
  it("produces contiguous chunks within the character budget", () => {
    const text =
      "Alpha came first. Beta followed soon. Gamma was next in line. " +
      "Delta arrived later. Epsilon closed the set. Zeta opened a new one.";
    const maxChars = 60;
    const chunks = buildNarrationChunks(text, { maxChars });
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      // A single sentence longer than the budget is never split; everything else
      // must respect it (with a small tolerance for merges).
      const multi = splitSentences(c.text).length > 1;
      if (multi) expect(c.text.length).toBeLessThanOrEqual(maxChars + 10);
    }
    // contiguity: concatenating yields the same normalized text
    const joined = chunks.map((c) => c.text).join(" ");
    expect(normalizeForSpeech(text).replace(/\s+/g, " ")).toBe(joined.replace(/\s+/g, " "));
  });
});

describe("wav encoder", () => {
  it("writes a valid 16-bit PCM WAV of the expected size", async () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const blob = encodeWav(samples, 24000);
    expect(blob.size).toBe(44 + samples.length * 2);
    const buf = new Uint8Array(await blob.arrayBuffer());
    const magic = String.fromCharCode(...buf.slice(0, 4));
    const wave = String.fromCharCode(...buf.slice(8, 12));
    expect(magic).toBe("RIFF");
    expect(wave).toBe("WAVE");
  });
});

describe("fsrs spaced repetition", () => {
  it("schedules a new card as due now and pushes the due date after a Good review", () => {
    const now = new Date();
    const card = createCard(now);
    expect(card.due.getTime()).toBeLessThanOrEqual(now.getTime() + 1000);
    expect(isDue(card, now)).toBe(true);

    const good = reviewCard(card, "good", now);
    expect(good.due.getTime()).toBeGreaterThan(now.getTime());
    expect(isDue(good, now)).toBe(false);
  });

  it("Again keeps the card due sooner than Easy", () => {
    const now = new Date();
    const again = reviewCard(createCard(now), "again", now);
    const easy = reviewCard(createCard(now), "easy", now);
    expect(again.due.getTime()).toBeLessThan(easy.due.getTime());
  });
});

describe("content hashing", () => {
  it("is deterministic and 64 hex chars", async () => {
    const a = await sha256Hex("fire counsel");
    const b = await sha256Hex("fire counsel");
    const c = await sha256Hex("fire counsel reader");
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
});
