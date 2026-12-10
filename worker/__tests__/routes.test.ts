import { describe, expect, it } from "vitest";
import worker from "../index";
import type { Env } from "../types";

const SYNC_TOKEN = "route-sync-secret";
const ADMIN_TOKEN = "route-admin-secret";
const BASE = "https://reader.example";

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `routes-${ipCounter}`;
}

function call(
  path: string,
  init: RequestInit = {},
  env: Partial<Env> = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("CF-Connecting-IP", nextIp());
  return worker.fetch(
    new Request(`${BASE}${path}`, { ...init, headers }),
    { SYNC_TOKEN, ADMIN_TOKEN, ...env } as Env,
  );
}

function cookieFrom(response: Response): string {
  const setCookie = response.headers.get("Set-Cookie") ?? "";
  const match = setCookie.match(/fc_reader_session=([^;]+)/);
  if (!match) throw new Error(`No session cookie in: ${setCookie}`);
  return `fc_reader_session=${match[1]}`;
}

async function login(ip = nextIp()): Promise<string> {
  const response = await worker.fetch(
    new Request(`${BASE}/api/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip },
      body: JSON.stringify({ token: SYNC_TOKEN, ownerId: "route-owner" }),
    }),
    { SYNC_TOKEN, ADMIN_TOKEN } as Env,
  );
  expect(response.status).toBe(200);
  return cookieFrom(response);
}

describe("health and routing", () => {
  it("reports configuration without leaking secrets", async () => {
    const response = await call("/api/health");
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain('"ok":true');
    expect(body).not.toContain(SYNC_TOKEN);
    expect(body).not.toContain(ADMIN_TOKEN);
  });

  it("404s unknown routes", async () => {
    const response = await call("/api/nope");
    expect(response.status).toBe(404);
  });

  it("rejects malformed JSON with 400", async () => {
    const response = await call("/api/session", { method: "POST", body: "{broken" });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body).toMatchObject({ code: "INVALID_JSON" });
  });

  it("rejects oversized payloads with 413", async () => {
    const response = await call("/api/session", {
      method: "POST",
      body: JSON.stringify({ token: "x".repeat(510_000) }),
    });
    expect(response.status).toBe(413);
    const body = await response.json();
    expect(body).toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
  });
});

describe("session flow", () => {
  it("rejects a wrong sync token", async () => {
    const response = await call("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "wrong" }),
    });
    expect(response.status).toBe(401);
  });

  it("exchanges the token for a cookie and authenticates sync routes", async () => {
    const cookie = await login();
    // No database configured: auth succeeds, then the handler reports 503.
    const response = await call("/api/sync/documents", {
      method: "GET",
      headers: { Cookie: cookie },
    });
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body).toMatchObject({ error: "Database not configured" });
  });

  it("requires a session for sync routes", async () => {
    const response = await call("/api/sync/documents", { method: "GET" });
    expect(response.status).toBe(401);
  });

  it("clears the session cookie on DELETE", async () => {
    const response = await call("/api/session", { method: "DELETE" });
    expect(response.status).toBe(200);
    expect(response.headers.get("Set-Cookie")).toContain("fc_reader_session=;");
  });
});

describe("admin gate", () => {
  it("requires the X-Admin-Request header", async () => {
    const response = await call("/api/admin/overview");
    expect(response.status).toBe(403);
  });

  it("requires admin authentication", async () => {
    const response = await call("/api/admin/overview", { headers: { "X-Admin-Request": "1" } });
    expect(response.status).toBe(401);
  });

  it("rejects a wrong admin token", async () => {
    const response = await call("/api/admin/session", {
      method: "POST",
      headers: { "X-Admin-Request": "1", "Content-Type": "application/json" },
      body: JSON.stringify({ token: "wrong" }),
    });
    expect(response.status).toBe(401);
  });

  it("authenticates with the bearer token up to the database check", async () => {
    const response = await call("/api/admin/overview", {
      headers: { "X-Admin-Request": "1", Authorization: `Bearer ${ADMIN_TOKEN}` },
    });
    // Auth passed; no DATABASE_URL in this fixture.
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body).toMatchObject({ error: "Database not configured" });
  });
});

describe("rag gate", () => {
  it("requires a session before RAG status", async () => {
    const response = await call("/api/rag/status");
    expect(response.status).toBe(401);
  });

  it("reaches the database check once authenticated", async () => {
    const cookie = await login();
    const response = await call("/api/rag/status", { headers: { Cookie: cookie } });
    expect(response.status).toBe(503);
  });
});
