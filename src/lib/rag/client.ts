import type {
  RagGeneratePayload,
  RagGenerateResponse,
  RagIndexPayload,
  RagIndexResult,
  RagQueryPayload,
  RagQueryResponse,
  RagStatus,
} from "./types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "");

export class RagApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "RagApiError";
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new RagApiError(
      typeof data.error === "string" ? data.error : `Request failed (${response.status})`,
      response.status,
      typeof data.code === "string" ? data.code : undefined,
    );
  }
  return data as T;
}

export function getRagStatus(signal?: AbortSignal): Promise<RagStatus> {
  return apiFetch<RagStatus>("/rag/status", { method: "GET", signal });
}

export function indexDocument(payload: RagIndexPayload, signal?: AbortSignal): Promise<RagIndexResult> {
  return apiFetch<RagIndexResult>("/rag/index", {
    method: "POST",
    signal,
    body: JSON.stringify(payload),
  });
}

export function queryRag(payload: RagQueryPayload, signal?: AbortSignal): Promise<RagQueryResponse> {
  return apiFetch<RagQueryResponse>("/rag/query", {
    method: "POST",
    signal,
    body: JSON.stringify(payload),
  });
}

export function generateRag(payload: RagGeneratePayload, signal?: AbortSignal): Promise<RagGenerateResponse> {
  return apiFetch<RagGenerateResponse>("/rag/generate", {
    method: "POST",
    signal,
    body: JSON.stringify(payload),
  });
}
