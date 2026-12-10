import type { TTSMode, TTSProvider } from "./types";
import { SpeechSynthesisProvider } from "./speechSynthesis";
import { KokoroTTSProvider } from "./kokoroInBrowser";
import { ServerTTSProvider } from "./kokoro";

const browser = new SpeechSynthesisProvider();
const kokoro = new KokoroTTSProvider();
const server = new ServerTTSProvider();

export function getTTSProvider(mode: TTSMode): TTSProvider {
  if (mode === "kokoro") return kokoro.isKokoroAvailable ? kokoro : browser;
  return mode === "server" ? server : browser;
}

export function getVoiceLabel(mode: TTSMode, voiceId: string): string {
  if (mode === "kokoro") return voiceId ? `${voiceId} · Kokoro` : "Kokoro (auto)";
  if (mode === "server") return voiceId ? `${voiceId} · self-hosted` : "Self-hosted TTS";
  return voiceId || "System default";
}

export function isKokoroAvailable(): boolean {
  return kokoro.isKokoroAvailable;
}
