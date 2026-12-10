import type { TTSMode, TTSProvider } from "./types";
import { SpeechSynthesisProvider } from "./speechSynthesis";
import { ServerTTSProvider } from "./kokoro";

const browser = new SpeechSynthesisProvider();
const server = new ServerTTSProvider();

export function getTTSProvider(mode: TTSMode): TTSProvider {
  return mode === "server" ? server : browser;
}

export function getVoiceLabel(mode: TTSMode, voiceId: string): string {
  return mode === "server" ? `${voiceId} · self-hosted` : voiceId || "System default";
}
