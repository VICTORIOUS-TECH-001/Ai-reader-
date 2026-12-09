// Audiobook export (OpenReader-style artifacts).
//
// Given the ordered, contiguous narration segments produced by the engine, we
// emit a single WAV, a WebVTT subtitle/caption file aligned to the merged
// timeline, a JSON manifest (source mapping + per-segment timings), and package
// everything into a ZIP. No external encoders required.

import { concatFloat32, encodeWav } from "./wav";
import { createZip, type ZipEntry } from "./zip";
import type { SegmentAudio } from "./sync";

export interface AudiobookMeta {
  title: string;
  author?: string;
  voiceId: string;
  speed: number;
  docId: string;
  createdAt: number;
}

export function buildManifest(segments: SegmentAudio[], meta: AudiobookMeta) {
  let cursorMs = 0;
  const chapters = segments.map((s) => {
    const entry = {
      index: s.index,
      text: s.text,
      words: s.words,
      durationMs: Math.round(s.durationMs),
      startMs: Math.round(cursorMs),
      endMs: Math.round(cursorMs + s.durationMs),
      sampleRate: s.sampleRate,
      wordTimings: s.wordTimings,
    };
    cursorMs += s.durationMs;
    return entry;
  });
  return {
    format: "fire-counsel-audiobook/v1",
    title: meta.title,
    author: meta.author ?? null,
    voiceId: meta.voiceId,
    speed: meta.speed,
    docId: meta.docId,
    createdAt: meta.createdAt,
    totalDurationMs: Math.round(cursorMs),
    segments: chapters,
  };
}

/** WebVTT with one cue per word, aligned to the merged audiobook timeline. */
export function buildVTT(segments: SegmentAudio[]): string {
  const lines = ["WEBVTT", ""];
  let cursorMs = 0;
  for (const s of segments) {
    for (const w of s.wordTimings) {
      const start = cursorMs + w.startMs;
      const end = cursorMs + w.endMs;
      lines.push(`${fmtTime(start)} --> ${fmtTime(end)}`);
      lines.push(w.word);
      lines.push("");
    }
    cursorMs += s.durationMs;
  }
  return lines.join("\n");
}

function fmtTime(ms: number): string {
  const totalSec = ms / 1000;
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = Math.floor(totalSec % 60);
  const cs = Math.floor((ms % 1000) / 10);
  return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(cs)}`;
}
function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

export function buildAudiobookWav(segments: SegmentAudio[]): Blob {
  const sampleRate = segments[0]?.sampleRate ?? 24000;
  const merged = concatFloat32(segments.map((s) => s.audio));
  return encodeWav(merged, sampleRate);
}

export interface ExportBundle {
  wav: Blob;
  vtt: string;
  manifest: string;
  zip: Blob;
}

export async function buildExportBundle(segments: SegmentAudio[], meta: AudiobookMeta): Promise<ExportBundle> {
  const wav = buildAudiobookWav(segments);
  const vtt = buildVTT(segments);
  const manifest = JSON.stringify(buildManifest(segments, meta), null, 2);

  const slug = meta.title.replace(/[^a-z0-9]+/gi, "_").toLowerCase().slice(0, 48) || "audiobook";
  const entries: ZipEntry[] = [
    { name: `${slug}.wav`, data: new Uint8Array(await wav.arrayBuffer()) },
    { name: `${slug}.vtt`, data: new TextEncoder().encode(vtt) },
    { name: `${slug}.manifest.json`, data: new TextEncoder().encode(manifest) },
  ];
  const zip = createZip(entries);
  return { wav, vtt, manifest, zip };
}
