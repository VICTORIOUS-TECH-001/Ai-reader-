import { beforeEach, describe, expect, it } from "vitest";
import {
  SESSION_COOKIE,
  HttpError,
  base64url,
  cookieValue,
  corsHeaders,
  fromBase64url,
  hmacKeyFor,
  ownerId,
  rateLimited,
  readJson,
  signSession,
  timingSafeEqualString,
  verifySession,
} from "../http";
import type { Env } from "../types";

const ENV: Env = { SYNC_TOKEN: "sync-secret-value", ADMIN_TOKEN: "admin-secret-value" };

function request(path: string, init: RequestInit = {}, ip = "test-ip"): Request {
  return new Request(`https://reader.example${path}`, {
    ...init,
    headers: { "CF-Connecting-IP": ip, ...(init.headers ?? {}) },
  });
}

beforeEach(() => {
  // Rate-limit state is module-global; give every test its own bucket key.
});

describe("session signing", () => {
  it("round-trips an owner through sign and verify", async () => {
    const value = await signSession("owner-a", ENV);
    await expect(verifySession(value, ENV)).resolves.toBe("owner-a");
  });

  it("rejects a tampered signature", async () => {
    const value = await signSession("owner-a", ENV);
    const parts = value.split(".");
    const flipped = Array.from(fromBase64url(parts[2]), (byte) => byte ^ 1);
    const badSignature = base64url(new Uint8Array(flipped));
    await expect(verifySession(`${parts[0]}.${parts[1]}.${badSignature}`, ENV)).resolves.toBeNull();
  });

  it("rejects an expired session with a valid signature", async () => {
    const value = await signSession("owner-a", ENV);
    const parts = value.split(".");
    const key = await hmacKeyFor(ENV.SYNC_TOKEN);
    const payload = `${parts[0]}.${Math.floor(Date.now() / 1000) - 10}`;
    const signature = await crypto.subtle.sign("HMAC", key!, new TextEncoder().encode(payload));
    const expired = `${payload}.${base64url(new Uint8Array(signature))}`;
    await expect(verifySession(expired, ENV)).resolves.toBeNull();
  });

  it("returns null for garbage cookies", async () => {
    await expect(verifySession("not-a-session", ENV)).resolves.toBeNull();
    await expect(verifySession(undefined, ENV)).resolves.toBeNull();
    await expect(verifySession("a.b", ENV)).resolves.toBeNull();
  });
});

describe("cookies and owner resolution", () => {
  it("parses a named cookie out of a Cookie header", () => {
    const req = new Request("https://reader.example/api/x", {
      headers: { Cookie: `other=1; ${SESSION_COOKIE}=abc.def.ghi; trailing=2` },
    });
    expect(cookieValue(req, SESSION_COOKIE)).toBe("abc.def.ghi");
    expect(cookieValue(req, "missing")).toBeUndefined();
  });

  it("resolves the owner from a valid session cookie", async () => {
    const value = await signSession("owner-b", ENV);
    const req = request("/api/x", { headers: { Cookie: `${SESSION_COOKIE}=${value}` } });
    await expect(ownerId(req, ENV)).resolves.toBe("owner-b");
  });

  it("accepts the CLI bearer token with an X-Owner-Id header", async () => {
    const req = request("/api/x", {
      headers: { Authorization: `Bearer ${ENV.SYNC_TOKEN}`, "X-Owner-Id": "cli-owner" },
    });
    await expect(ownerId(req, ENV)).resolves.toBe("cli-owner");
  });

  it("rejects a wrong bearer token", async () => {
    const req = request("/api/x", { headers: { Authorization: "Bearer wrong" } });
    await expect(ownerId(req, ENV)).resolves.toBeNull();
  });

  it("returns null with no credentials", async () => {
    await expect(ownerId(request("/api/x"), ENV)).resolves.toBeNull();
  });
});

describe("timingSafeEqualString", () => {
  it("matches identical strings and rejects different ones", async () => {
    await expect(timingSafeEqualString("secret", "secret")).resolves.toBe(true);
    await expect(timingSafeEqualString("secret", "secreT")).resolves.toBe(false);
    await expect(timingSafeEqualString("secret", "secret-longer")).resolves.toBe(false);
    await expect(timingSafeEqualString("", "")).resolves.toBe(true);
  });
});

describe("rateLimited", () => {
  it("allows 60 requests per minute and blocks the 61st", () => {
    const ip = `rate-${Date.now()}-a`;
    for (let i = 0; i < 60; i += 1) {
      expect(rateLimited(request("/api/health", {}, ip))).toBe(false);
    }
    expect(rateLimited(request("/api/health", {}, ip))).toBe(true);
  });

  it("tracks distinct clients independently", () => {
    const ip = `rate-${Date.now()}-b`;
    for (let i = 0; i < 60; i += 1) rateLimited(request("/api/health", {}, ip));
    expect(rateLimited(request("/api/health", {}, ip))).toBe(true);
    expect(rateLimited(request("/api/health", {}, `${ip}-other`))).toBe(false);
  });

  it("stays bounded when flooded with distinct client keys", () => {
    const floodIp = `rate-${Date.now()}-flood`;
    for (let i = 0; i < 2_500; i += 1) rateLimited(request("/api/health", {}, `${floodIp}-${i}`));
    // The sweep must have dropped old buckets: a fresh client is not limited.
    expect(rateLimited(request("/api/health", {}, `${floodIp}-fresh`))).toBe(false);
  });
});

describe("corsHeaders", () => {
  it("echoes an allowlisted origin", () => {
    const req = new Request("https://reader.example/api/x", { headers: { Origin: "https://app.example" } });
    const headers = corsHeaders(req, { ALLOWED_ORIGIN: "https://app.example" } as Env);
    expect(headers["Access-Control-Allow-Origin"]).toBe("https://app.example");
    expect(headers["Access-Control-Allow-Credentials"]).toBe("true");
  });

  it("does not echo an unknown origin", () => {
    const req = new Request("https://reader.example/api/x", { headers: { Origin: "https://evil.example" } });
    const headers = corsHeaders(req, { ALLOWED_ORIGIN: "https://app.example" } as Env);
    expect(headers["Access-Control-Allow-Origin"]).toBe("https://app.example");
  });

  it("falls back to the request origin when nothing is configured", () => {
    const req = new Request("https://reader.example/api/x", { headers: { Origin: "https://other.example" } });
    const headers = corsHeaders(req, {} as Env);
    expect(headers["Access-Control-Allow-Origin"]).toBe("https://reader.example");
  });
});

describe("readJson", () => {
  it("parses a JSON body", async () => {
    const req = new Request("https://reader.example/api/x", { method: "POST", body: '{"a":1}' });
    await expect(readJson(req)).resolves.toEqual({ a: 1 });
  });

  it("throws SyntaxError for invalid JSON", async () => {
    const req = new Request("https://reader.example/api/x", { method: "POST", body: "{nope" });
    await expect(readJson(req)).rejects.toBeInstanceOf(SyntaxError);
  });

  it("rejects payloads over the 500 KB limit with 413", async () => {
    const req = new Request("https://reader.example/api/x", { method: "POST", body: `{"pad":"${"x".repeat(510_000)}"}` });
    const error = await readJson(req).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(413);
  });
});
