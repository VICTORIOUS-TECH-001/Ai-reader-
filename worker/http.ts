/// <reference types="@cloudflare/workers-types" />
import type { Env } from "./types";

export const SESSION_COOKIE = "fc_reader_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

const buckets = new Map<string, number[]>();
const encoder = new TextEncoder();

export function rateLimited(request: Request): boolean {
  const key = request.headers.get("CF-Connecting-IP") ?? "anonymous";
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((time) => now - time < 60_000);
  hits.push(now);
  buckets.set(key, hits);
  return hits.length > 60;
}

export function corsHeaders(request: Request, env: Env): Record<string, string> {
  const configured = (env.ALLOWED_ORIGIN ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const origin = request.headers.get("Origin");
  const fallback = configured[0] ?? new URL(request.url).origin;
  const allowOrigin = origin && configured.includes(origin) ? origin : fallback;
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Owner-Id, X-Admin-Request",
    Vary: "Origin",
  };
}

export function json(
  data: unknown,
  status: number,
  request: Request,
  env: Env,
  extra: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      ...corsHeaders(request, env),
      ...extra,
    },
  });
}

export async function readJson<T>(request: Request): Promise<T> {
  const text = await request.text();
  if (text.length > 500_000) throw new Error("Payload too large");
  return JSON.parse(text) as T;
}

export function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export async function hmacKeyFor(secret: string | undefined): Promise<CryptoKey | null> {
  if (!secret) return null;
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function signSession(owner: string, env: Env): Promise<string> {
  const key = await hmacKeyFor(env.SYNC_TOKEN);
  if (!key) throw new Error("SYNC_TOKEN is not configured");
  const payload = `${base64url(encoder.encode(owner))}.${Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS}`;
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return `${payload}.${base64url(new Uint8Array(signature))}`;
}

export async function verifySession(value: string | undefined, env: Env): Promise<string | null> {
  if (!value) return null;
  const key = await hmacKeyFor(env.SYNC_TOKEN);
  if (!key) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [encodedOwner, expiry, signature] = parts;
  const payload = `${encodedOwner}.${expiry}`;
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    fromBase64url(signature) as BufferSource,
    encoder.encode(payload),
  );
  if (!valid) return null;
  if (Number(expiry) * 1000 < Date.now()) return null;
  try {
    return new TextDecoder().decode(fromBase64url(encodedOwner));
  } catch {
    return null;
  }
}

export function cookieValue(request: Request, name: string): string | undefined {
  const cookies = request.headers.get("Cookie") ?? "";
  for (const part of cookies.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return undefined;
}

export async function ownerId(request: Request, env: Env): Promise<string | null> {
  const sessionOwner = await verifySession(cookieValue(request, SESSION_COOKIE), env);
  if (sessionOwner) return sessionOwner;
  // Server-to-server / CLI access: the bearer token is a server secret and is
  // never shipped to the browser. Only a token holder may choose ownerId.
  const auth = request.headers.get("Authorization");
  if (env.SYNC_TOKEN && auth === `Bearer ${env.SYNC_TOKEN}`) {
    return request.headers.get("X-Owner-Id")?.trim() || "default";
  }
  return null;
}

export async function fetchWithTimeout(input: string, init: RequestInit, timeoutMs = 30_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
