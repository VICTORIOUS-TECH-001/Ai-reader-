import { useEffect, useRef, useState } from "react";
import { Sparkles, Send, AlertTriangle, BookOpen } from "lucide-react";
import { AIAssistant } from "@/lib/ai/manager";
import { session } from "@/lib/docSession";
import { useApp } from "@/store/appStore";
import { db } from "@/lib/db/schema";
import { listConversations, putConversation } from "@/lib/db/localStore";
import { Button, Card } from "@/components/ui";
import type { ChatConversation, ChatMessage } from "@/types";

const SYSTEM_HINTS = [
  "Summarize this document in 5 bullet points.",
  "Explain this like I'm a beginner.",
  "Extract the key principles and definitions.",
  "Create 5 quiz questions from this text.",
];

export function AIView() {
  const activeDocId = useApp((s) => s.activeDocId);
  const aiSeed = useApp((s) => s.aiSeed);
  const setAiSeed = useApp((s) => s.setAiSeed);
  const setView = useApp((s) => s.setView);

  const [assistant] = useState(() => new AIAssistant());
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const convIdRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (aiSeed) {
      setInput(aiSeed);
      setAiSeed(null);
    }
  }, [aiSeed, setAiSeed]);

  useEffect(() => {
    void scrollRef.current?.scrollTo({ top: 1e9 });
  }, [messages]);

  // Load or initialise the per-document conversation (chat history in local store).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const convs = await listConversations(activeDocId ? { docId: activeDocId } : undefined);
      if (cancelled) return;
      if (convs.length > 0) {
        convIdRef.current = convs[0].id;
        setMessages(convs[0].messages);
      } else {
        convIdRef.current = `conv_${Date.now()}`;
        setMessages([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeDocId]);

  async function persist(next: ChatMessage[]) {
    if (!convIdRef.current) return;
    const conv: ChatConversation = {
      id: convIdRef.current,
      docId: activeDocId ?? undefined,
      title: next.find((m) => m.role === "user")?.content.slice(0, 60) || "Conversation",
      messages: next,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await putConversation(conv);
  }

  async function send(question: string) {
    if (!question.trim() || busy) return;
    if (!assistant.isEnabled) return;
    setBusy(true);
    const userMsg: ChatMessage = { role: "user", content: question, createdAt: Date.now() };
    const assistantMsg: ChatMessage = { role: "assistant", content: "", createdAt: Date.now() };
    const next = [...messages, userMsg, assistantMsg];
    setMessages(next);
    setInput("");

    const chunks = await session.ensureChunks();
    try {
      const { answer, citations } = await assistant.ask(question, chunks, {
        onToken: (delta) => {
          setMessages((prev) => {
            const copy = [...prev];
            copy[copy.length - 1] = { ...copy[copy.length - 1], content: copy[copy.length - 1].content + delta };
            return copy;
          });
        },
      });
      const final = [
        ...next.slice(0, -1),
        { role: "assistant" as const, content: answer, citations, createdAt: Date.now() },
      ];
      setMessages(final);
      await persist(final);
    } catch (e) {
      const final = [...next.slice(0, -1), { role: "assistant" as const, content: `Error: ${(e as Error).message}`, createdAt: Date.now() }];
      setMessages(final);
    } finally {
      setBusy(false);
    }
  }

  if (!assistant.isEnabled) {
    return (
      <div className="p-8">
        <Card className="max-w-xl mx-auto">
          <h2 className="font-semibold flex items-center gap-2"><AlertTriangle size={18} className="text-counsel-warn" /> AI disabled</h2>
          <p className="text-sm text-counsel-ash mt-2">
            No AI provider is configured. Set <code className="text-counsel-glow">VITE_AI_PROVIDER</code> (e.g. <code>ollama</code> or <code>glm</code>)
            with the matching endpoint/key in your environment, then reload. The reader, listen studio and study tools
            work fully without AI.
          </p>
          <Button className="mt-4" onClick={() => setView("settings")}>Open Settings</Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <header className="flex items-center justify-between px-6 py-4 border-b border-counsel-line">
        <div>
          <h1 className="text-lg font-semibold flex items-center gap-2"><Sparkles size={18} className="text-counsel-ember" /> Ask Document</h1>
          <p className="text-xs text-counsel-muted">Grounded in the open document · provider: {assistant.providerLabel}</p>
        </div>
      </header>

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-6 space-y-4">
        {messages.length === 0 && (
          <div className="text-center text-counsel-muted text-sm py-8">
            Ask anything about the open document. Answers cite the source with [p.N] markers.
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div className={`max-w-[80%] panel p-3 ${m.role === "user" ? "border-counsel-ember/40" : ""}`}>
              <div className="text-xs uppercase tracking-wide text-counsel-muted mb-1">{m.role}</div>
              <div className="reader-prose text-[15px] whitespace-pre-wrap">{m.content || (busy && i === messages.length - 1 ? "…" : "")}</div>
              {m.citations && m.citations.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {m.citations.map((c, ci) => (
                    <button
                      key={ci}
                      className="chip border-counsel-ember/40 text-counsel-glow hover:bg-counsel-ember/10"
                      onClick={() => setView("reader")}
                      title={c.snippet}
                    >
                      <BookOpen size={11} /> p.{c.page}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-counsel-line p-4 space-y-2">
        <div className="flex flex-wrap gap-1">
          {SYSTEM_HINTS.map((h) => (
            <button key={h} className="chip hover:border-counsel-ember/50" onClick={() => setInput(h)}>{h}</button>
          ))}
        </div>
        <div className="flex gap-2">
          <textarea
            className="input min-h-[44px] resize-none"
            placeholder="Ask about this document…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
            }}
          />
          <Button variant="primary" onClick={() => send(input)} disabled={busy || !input.trim()}>
            <Send size={16} />
          </Button>
        </div>
      </div>
    </div>
  );
}
