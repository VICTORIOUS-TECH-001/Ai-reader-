// Content hashing utilities.
// SHA-256 is used for duplicate detection and for de-duplicating cached audio
// (document hash + normalized text hash + voice + settings).

export async function sha256Hex(input: ArrayBuffer | Uint8Array | string): Promise<string> {
  let bytes: Uint8Array;
  if (typeof input === "string") {
    bytes = new TextEncoder().encode(input);
  } else if (input instanceof Uint8Array) {
    bytes = input;
  } else {
    bytes = new Uint8Array(input);
  }
  const digest = await crypto.subtle.digest("SHA-256", bytes as unknown as BufferSource);
  return bufToHex(digest);
}

export function bufToHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function hashString(input: string): string {
  // Synchronous, non-cryptographic fallback (FNV-1a) for cheap in-memory keys.
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

// A stable normalized hash for narration text so that re-generating the same
// cleaned text (whitespace repaired, etc.) hits the audio cache.
export async function textHash(normalized: string): Promise<string> {
  return sha256Hex(normalized);
}
