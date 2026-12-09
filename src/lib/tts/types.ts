// TTS provider abstractions. A provider turns a single text segment into mono
// Float32 PCM so the rest of the app (playback, sync, export) is provider-agnostic.

export interface VoiceOption {
  id: string; // provider-specific voice id
  label: string;
  lang: string; // BCP-47
  gender: "female" | "male" | "neutral";
}

export interface GenerateOptions {
  voice: string;
  speed: number;
}

export interface RawAudio {
  audio: Float32Array; // mono, -1..1
  samplerate: number;
}

export interface TTSProvider {
  id: "kokoro" | "speech-synthesis";
  label: string;
  isLocal: boolean;
  /** Whether this provider needs an async model/engine warm-up. */
  needsWarmup: boolean;
  warmup?(): Promise<void>;
  listVoices(): Promise<VoiceOption[]>;
  generate(text: string, opts: GenerateOptions): Promise<RawAudio>;
}

// A curated subset of Kokoro's English voices for quick selection.
export const KOKORO_VOICES: VoiceOption[] = [
  { id: "af_heart", label: "Heart (female, US)", lang: "en-US", gender: "female" },
  { id: "af_alloy", label: "Alloy (female, US)", lang: "en-US", gender: "female" },
  { id: "af_aoede", label: "Aoede (female, US)", lang: "en-US", gender: "female" },
  { id: "af_bella", label: "Bella (female, US)", lang: "en-US", gender: "female" },
  { id: "af_nova", label: "Nova (female, US)", lang: "en-US", gender: "female" },
  { id: "af_sarah", label: "Sarah (female, US)", lang: "en-US", gender: "female" },
  { id: "am_adam", label: "Adam (male, US)", lang: "en-US", gender: "male" },
  { id: "am_echo", label: "Echo (male, US)", lang: "en-US", gender: "male" },
  { id: "am_onyx", label: "Onyx (male, US)", lang: "en-US", gender: "male" },
  { id: "am_puck", label: "Puck (male, US)", lang: "en-US", gender: "male" },
  { id: "bf_emma", label: "Emma (female, UK)", lang: "en-GB", gender: "female" },
  { id: "bf_isabella", label: "Isabella (female, UK)", lang: "en-GB", gender: "female" },
  { id: "bm_george", label: "George (male, UK)", lang: "en-GB", gender: "male" },
  { id: "bm_lewis", label: "Lewis (male, UK)", lang: "en-GB", gender: "male" },
];
