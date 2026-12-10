export type TTSMode = "browser" | "server" | "kokoro";

export interface TTSOptions {
  voiceId: string;
  speed: number;
  signal?: AbortSignal;
  onBoundary?: (charIndex: number) => void;
}

export interface SynthesizedChunk {
  blob: Blob;
  mimeType: string;
  sampleRate: number;
  durationMs: number;
}

export interface TTSProvider {
  mode: TTSMode;
  label: string;
  canCaptureAudio: boolean;
  listVoices(): Promise<Array<{ id: string; name: string; language: string }>>;
  speak(text: string, opts: TTSOptions): Promise<void>;
  synthesize(text: string, opts: TTSOptions): Promise<SynthesizedChunk>;
  cancel(): void;
}
