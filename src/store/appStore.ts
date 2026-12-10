import { useEffect, useState } from "react";
import { create } from "zustand";
import { getPreferences, setPreferences } from "@/lib/db/localStore";
import { session } from "@/lib/docSession";
import { audioEngine, type PlayerSnapshot } from "@/lib/tts/engine";
import type { TTSMode } from "@/lib/tts/types";
import type { StoredDocument, UserPreferences, View } from "@/types";

export interface Toast {
  id: string;
  message: string;
  tone: "info" | "success" | "error";
  action?: { label: string; onClick: () => void };
}

interface AppStore {
  view: View;
  activeDocId: string | null;
  activeDocument: StoredDocument | null;
  sidebarOpen: boolean;
  preferences: UserPreferences;
  hydrated: boolean;
  searchQuery: string;
  selection: { text: string; page?: number; chapter?: string; x?: number; y?: number } | null;
  aiSeed: string | null;
  speedText: string | null;
  dictionarySeed: string | null;
  toasts: Toast[];
  busy: boolean;
  setView: (view: View) => void;
  setSidebarOpen: (open: boolean) => void;
  setSearchQuery: (query: string) => void;
  setSelection: (selection: AppStore["selection"]) => void;
  setAiSeed: (seed: string | null) => void;
  setSpeedText: (text: string | null) => void;
  setDictionarySeed: (word: string | null) => void;
  setBusy: (busy: boolean) => void;
  hydrate: () => Promise<void>;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  openDocument: (id: string) => Promise<void>;
  readAloud: (doc: StoredDocument, options?: { fromPage?: number; mode?: TTSMode; voiceId?: string }) => Promise<void>;
  notify: (message: string, tone?: Toast["tone"], action?: Toast["action"]) => void;
  dismissToast: (id: string) => void;
}

let toastCounter = 0;

export const useApp = create<AppStore>((set, get) => ({
  view: "dashboard",
  activeDocId: null,
  activeDocument: null,
  sidebarOpen: false,
  preferences: getPreferencesDefault(),
  hydrated: false,
  searchQuery: "",
  selection: null,
  aiSeed: null,
  speedText: null,
  dictionarySeed: null,
  toasts: [],
  busy: false,

  setView: (view) => set({ view, sidebarOpen: false }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSelection: (selection) => set({ selection }),
  setAiSeed: (aiSeed) => set({ aiSeed }),
  setSpeedText: (speedText) => set({ speedText }),
  setDictionarySeed: (dictionarySeed) => set({ dictionarySeed }),
  setBusy: (busy) => set({ busy }),
  hydrate: async () => {
    const preferences = await getPreferences();
    applyTheme(preferences);
    set({ preferences, hydrated: true });
    if ("speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
    }
  },
  updatePreferences: async (patch) => {
    const preferences = { ...get().preferences, ...patch, updatedAt: Date.now() };
    applyTheme(preferences);
    set({ preferences });
    await setPreferences(preferences);
  },
  openDocument: async (id) => {
    set({ busy: true });
    try {
      const doc = await session.open(id);
      set({ activeDocId: id, activeDocument: doc, view: "reader" });
    } catch (error) {
      get().notify(error instanceof Error ? error.message : String(error), "error");
    } finally {
      set({ busy: false });
    }
  },
  readAloud: async (doc, options = {}) => {
    try {
      await session.open(doc);
      const mode = options.mode ?? get().preferences.ttsMode;
      const voiceId = options.voiceId ?? get().preferences.ttsVoice;
      const speed = get().preferences.ttsSpeed;
      const job = await audioEngine.createJob(doc, {
        mode,
        voiceId,
        speed,
        page: options.fromPage,
        sourceText: options.fromPage
          ? (session.pageText.slice(Math.max(0, options.fromPage - 1)).join("\n\n") || session.fullText)
          : undefined,
      });
      await audioEngine.play(job.id, 0);
    } catch (error) {
      get().notify(error instanceof Error ? error.message : String(error), "error");
    }
  },
  notify: (message, tone = "info", action) => {
    const id = `toast_${++toastCounter}`;
    set({ toasts: [...get().toasts, { id, message, tone, action }] });
    setTimeout(() => get().dismissToast(id), action ? 10_000 : 5_500);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((toast) => toast.id !== id) }),
}));

function getPreferencesDefault(): UserPreferences {
  return {
    id: "default",
    theme: "dark",
    readerTheme: "dark",
    fontSize: 18,
    lineHeight: 1.7,
    fontFamily: "serif",
    margins: "normal",
    defaultWpm: 300,
    ttsSpeed: 1,
    ttsVoice: "",
    strictDocumentOnly: true,
    aiMode: "server",
    ttsMode: "browser",
    autoSync: false,
    reduceMotion: false,
    dailyGoalMinutes: 25,
    updatedAt: Date.now(),
  };
}

function applyTheme(preferences: UserPreferences): void {
  const theme = preferences.theme || preferences.readerTheme || "dark";
  document.documentElement.dataset.theme = theme;
  document.body.classList.toggle("reduce-motion", Boolean(preferences.reduceMotion));
}

export function usePlayerSnapshot(): PlayerSnapshot {
  const [snapshot, setSnapshot] = useState<PlayerSnapshot>(audioEngine.get());
  useEffect(() => audioEngine.subscribe(setSnapshot), []);
  return snapshot;
}
