export function encodeWav(buffer: AudioBuffer): Blob {
  const channels = Math.max(1, buffer.numberOfChannels);
  const frames = buffer.length;
  const bytesPerSample = 2;
  const dataSize = frames * channels * bytesPerSample;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);
  const writeString = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * bytesPerSample, true);
  view.setUint16(32, channels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);
  const data = Array.from({ length: channels }, (_, index) => buffer.getChannelData(index));
  let offset = 44;
  for (let frame = 0; frame < frames; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      const sample = Math.max(-1, Math.min(1, data[channel][frame] ?? 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([out], { type: "audio/wav" });
}

export async function decodeAudio(blob: Blob): Promise<AudioBuffer> {
  const AudioContextCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) throw new Error("Web Audio is unavailable in this browser");
  const ctx = new AudioContextCtor();
  try {
    return await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    await ctx.close();
  }
}

export async function concatAudioBuffers(buffers: AudioBuffer[]): Promise<AudioBuffer | null> {
  if (!buffers.length) return null;
  const sampleRate = Math.max(...buffers.map((buffer) => buffer.sampleRate));
  const channels = Math.max(...buffers.map((buffer) => buffer.numberOfChannels));
  const totalSeconds = buffers.reduce((sum, buffer) => sum + buffer.duration, 0);
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return null;
  const totalFrames = Math.ceil(totalSeconds * sampleRate) + buffers.length * 2;
  const Offline = window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!Offline) return null;
  const offline = new Offline(channels, totalFrames, sampleRate);
  let offset = 0;
  for (const buffer of buffers) {
    const source = offline.createBufferSource();
    source.buffer = buffer;
    source.connect(offline.destination);
    source.start(offset);
    offset += buffer.duration;
  }
  return offline.startRendering();
}
