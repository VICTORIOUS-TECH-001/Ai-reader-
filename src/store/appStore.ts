import { create } from "zustand";
import { kvGet, kvSet } from "@/lib/db/localStore";
import type { ReadingTheme } from "@/types";
import type { AIConfig } from "@/lib/ai/types";

export type ViewKey = "library" | "reader" | "listen" | "study" | "ai" | "settings";

export interface TtsSettings {
  provider: "kokoro" | "speech-synthesis";
  voiceId: string;
  speed: number;
}

interface AppState {
  view: ViewKey;
  activeDocId: string | null;
  readerTheme: ReadingTheme;
  tts: TtsSettings;
  hydrated: boolean;
  aiSeed: string | null;
  aiOverride: AIConfig | null;

  setView: (v: ViewKey) => void;
  openDocument: (id: string) => void;
  setReaderTheme: (t: ReadingTheme) => void;
  setTts: (patch: Partial<TtsSettings>) => void;
  setAiSeed: (s: string | null) => void;
  setAiOverride: (cfg: AIConfig | null) => void;
  hydrate: () => Promise<void>;
}

const DEFAULT_TTS: TtsSettings = {
  provider: "kokoro",
  voiceId: "af_heart",
  speed: 1,
};

export const useApp = create<AppState>((set, get) => ({
  view: "library",
  activeDocId: null,
  readerTheme: "dark",
  tts: DEFAULT_TTS,
  hydrated: false,
  aiSeed: null,
  aiOverride: null,

  setView: (view) => set({ view }),
  openDocument: (id) => set({ activeDocId: id, view: "reader" }),
  setReaderTheme: (readerTheme) => {
    void kvSet("readerTheme", readerTheme);
    set({ readerTheme });
  },
  setTts: (patch) => {
    const next = { ...get().tts, ...patch };
    void kvSet("tts", next);
    set({ tts: next });
  },
  hydrate: async () => {
    const [readerTheme, tts, aiOverride] = await Promise.all([
      kvGet<ReadingTheme>("readerTheme", "dark"),
      kvGet<TtsSettings>("tts", DEFAULT_TTS),
      kvGet<AIConfig | null>("aiOverride", null),
    ]);
    set({ readerTheme, tts, aiOverride, hydrated: true });
  },
  setAiSeed: (aiSeed) => set({ aiSeed }),
  setAiOverride: (aiOverride) => {
    void kvSet("aiOverride", aiOverride);
    set({ aiOverride });
  },
}));
