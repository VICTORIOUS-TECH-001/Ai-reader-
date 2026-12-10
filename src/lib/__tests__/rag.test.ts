import { afterEach, describe, expect, it, vi } from "vitest";
import { chunkPlainText } from "@/lib/rag/chunk";
import { decryptSecret, encryptSecret, maskSecret } from "@/lib/rag/crypto";
import { buildRagSystemPrompt, buildRagUserPrompt, selectSources } from "@/lib/rag/prompt";
import { chatWithProvider, embedWithProvider, type ProviderRuntimeConfig } from "@/lib/rag/providers";
import { normalizeSettings } from "@/lib/rag/settings";
import type { RagSource } from "@/lib/rag/types";

afterEach(() => {
  vi.unstubAllGlobals();
});

function source(id: string, excerpt: string): RagSource {
  return {
    id,
    documentId: `doc-${id}`,
    sourceDocumentId: `source-${id}`,
    title: `Document ${id}`,
    excerpt,
    page: Number(id) || undefined,
    score: 1 - Number(id) / 10,
    visibility: "private",
    citation: {},
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function requestBody(call: unknown[]): Record<string, unknown> {
  const init = call[1] as RequestInit;
  return JSON.parse(String(init.body)) as Record<string, unknown>;
}

function requestHeaders(call: unknown[]): Record<string, string> {
  const init = call[1] as RequestInit;
  return init.headers as Record<string, string>;
}

describe("RAG text and settings", () => {
  it("splits long text into bounded chunks with overlap", () => {
    const paragraph = "Sentence one has enough words to be useful. ".repeat(20);
    const chunks = chunkPlainText(paragraph, 200, 40);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.text.length <= 200)).toBe(true);
    expect(chunks[0].index).toBe(0);
    expect(chunks[1].text.length).toBeGreaterThan(0);
  });

  it("normalizes and clamps admin settings", () => {
    const settings = normalizeSettings({
      systemPrompt: "  Custom inner prompt  ",
      chatProvider: "not-a-provider",
      embeddingProvider: "anthropic",
      temperature: 5,
      topK: 99,
      maxContextChars: 10,
    });
    expect(settings.systemPrompt).toBe("Custom inner prompt");
    expect(settings.chatProvider).toBe("openai-compatible");
    expect(settings.embeddingProvider).toBe("openai-compatible");
    expect(settings.temperature).toBe(1);
    expect(settings.topK).toBe(12);
    expect(settings.maxContextChars).toBe(2_000);
  });

  it("builds a strict system prompt that preserves the admin prompt", () => {
    const prompt = buildRagSystemPrompt(
      normalizeSettings({ systemPrompt: "Be a careful legal research assistant." }),
      true,
    );
    expect(prompt).toContain("Be a careful legal research assistant.");
    expect(prompt).toContain("Use ONLY the supplied document excerpts");
    expect(prompt).toContain("[sN]");
  });

  it("selects sources within the context budget and labels them", () => {
    const sources = [source("1", "A".repeat(600)), source("2", "B".repeat(600)), source("3", "C".repeat(600))];
    const used = selectSources(sources, 800);
    expect(used.length).toBeLessThan(sources.length);
    expect(used[0].id).toBe("1");
    const { prompt } = buildRagUserPrompt("What does the document say?", used, 800);
    expect(prompt).toContain("[s1]");
    expect(prompt).toContain("QUESTION: What does the document say?");
  });

  it("returns a no-sources prompt without pretending to have evidence", () => {
    const { prompt, used } = buildRagUserPrompt("Explain this", [], 4_000);
    expect(used).toEqual([]);
    expect(prompt).toContain("NO RELEVANT SOURCES WERE FOUND");
  });
});

describe("RAG provider key encryption", () => {
  it("round-trips an API key and fails with the wrong secret", async () => {
    const encrypted = await encryptSecret("sk-super-secret-value", "key-material");
    expect(encrypted.ciphertext).not.toContain("sk-super-secret-value");
    expect(encrypted.iv).toBeTruthy();
    await expect(decryptSecret(encrypted.ciphertext, encrypted.iv, "key-material")).resolves.toBe("sk-super-secret-value");
    await expect(decryptSecret(encrypted.ciphertext, encrypted.iv, "wrong-material")).rejects.toThrow();
  });

  it("masks keys without revealing the middle", () => {
    expect(maskSecret("sk-1234567890abcdef")).toBe("sk-…cdef");
    expect(maskSecret("short")).toBe("••••");
    expect(maskSecret("")).toBe("");
  });
});

describe("External provider adapters", () => {
  const openAI: ProviderRuntimeConfig = {
    provider: "openai-compatible",
    apiKey: "sk-test",
    baseUrl: "https://providers.example/v1",
    chatModel: "chat-test",
    embeddingModel: "embed-test",
  };

  it("calls an OpenAI-compatible chat endpoint and reads the answer", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ choices: [{ message: { content: "Grounded answer" } }] }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await chatWithProvider(openAI, "System prompt", [{ role: "user", content: "Question" }], {
      temperature: 0.3,
      maxTokens: 50,
    });
    expect(result.text).toBe("Grounded answer");
    expect(result.provider).toBe("openai-compatible");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls[0] as unknown[];
    expect(call[0]).toBe("https://providers.example/v1/chat/completions");
    expect(requestHeaders(call).Authorization).toBe("Bearer sk-test");
    const body = requestBody(call);
    expect(body.model).toBe("chat-test");
    expect(body.temperature).toBe(0.3);
    expect(body.messages).toEqual([
      { role: "system", content: "System prompt" },
      { role: "user", content: "Question" },
    ]);
  });

  it("calls Anthropic with a separate system field", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ content: [{ type: "text", text: "Anthropic answer" }] }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await chatWithProvider(
      { provider: "anthropic", apiKey: "sk-ant", chatModel: "claude-test" },
      "System prompt",
      [{ role: "user", content: "Question" }],
    );
    expect(result.text).toBe("Anthropic answer");
    const call = fetchMock.mock.calls[0] as unknown[];
    expect(call[0]).toBe("https://api.anthropic.com/v1/messages");
    expect(requestHeaders(call)["x-api-key"]).toBe("sk-ant");
    expect(requestHeaders(call)["anthropic-version"]).toBe("2023-06-01");
    const body = requestBody(call);
    expect(body.system).toBe("System prompt");
    expect(body.model).toBe("claude-test");
  });

  it("calls Gemini with systemInstruction and x-goog-api-key", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({
      candidates: [{ content: { parts: [{ text: "Gemini answer" }] } }],
    }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await chatWithProvider(
      { provider: "gemini", apiKey: "goog-key", chatModel: "gemini-test" },
      "System prompt",
      [{ role: "user", content: "Question" }],
    );
    expect(result.text).toBe("Gemini answer");
    const call = fetchMock.mock.calls[0] as unknown[];
    expect(call[0]).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent");
    expect(requestHeaders(call)["x-goog-api-key"]).toBe("goog-key");
    const body = requestBody(call) as { systemInstruction: { parts: Array<{ text: string }> }; contents: Array<{ role: string }> };
    expect(body.systemInstruction.parts[0].text).toBe("System prompt");
    expect(body.contents[0].role).toBe("user");
  });

  it("sorts OpenAI-compatible embeddings by index", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({
      data: [{ index: 1, embedding: [4, 5, 6] }, { index: 0, embedding: [1, 2, 3] }],
    }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await embedWithProvider(openAI, ["first", "second"]);
    expect(result.embeddings).toEqual([[1, 2, 3], [4, 5, 6]]);
    const call = fetchMock.mock.calls[0] as unknown[];
    expect(call[0]).toBe("https://providers.example/v1/embeddings");
    expect(requestBody(call)).toMatchObject({ model: "embed-test", input: ["first", "second"] });
  });

  it("supports Gemini batch embeddings", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ embeddings: [{ values: [1, 2] }, { values: [3, 4] }] }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await embedWithProvider(
      { provider: "gemini", apiKey: "goog-key", embeddingModel: "text-embedding-test" },
      ["one", "two"],
    );
    expect(result.embeddings).toEqual([[1, 2], [3, 4]]);
    const call = fetchMock.mock.calls[0] as unknown[];
    expect(String(call[0])).toContain(":batchEmbedContents");
    expect(requestHeaders(call)["x-goog-api-key"]).toBe("goog-key");
  });

  it("rejects Anthropic as an embedding provider", async () => {
    vi.stubGlobal("fetch", vi.fn());
    await expect(
      embedWithProvider({ provider: "anthropic", apiKey: "sk-ant" }, ["text"]),
    ).rejects.toThrow(/does not provide an embeddings API/);
  });
});
