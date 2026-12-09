import { KokoroProvider } from "./kokoro";
import { SpeechSynthesisProvider } from "./speechSynthesis";
import type { TTSProvider } from "./types";

export function buildProvider(kind: "kokoro" | "speech-synthesis"): TTSProvider {
  return kind === "kokoro" ? new KokoroProvider() : new SpeechSynthesisProvider();
}
