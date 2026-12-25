"use client";

/**
 * Typed browser API client for TenderFlow Workers/D1/R2 backend.
 * Automatically sends session cookies and the X-CSRF-Token header on mutations.
 */

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
    requestId?: string,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

let cachedCsrfToken: string | null = null;

export function setCsrfToken(token: string | null): void {
  cachedCsrfToken = token;
}

export function getCsrfToken(): string | null {
  if (cachedCsrfToken) return cachedCsrfToken;
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|;\s*)tf_csrf=([^;]+)/);
  if (match) {
    try {
      cachedCsrfToken = decodeURIComponent(match[1]);
      return cachedCsrfToken;
    } catch {
      return match[1];
    }
  }
  return null;
}

interface Envelope<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId?: string;
}

export async function apiFetch<T>(
  path: string,
  options?: RequestInit & { skipAuthRedirect?: boolean },
): Promise<T> {
  const method = (options?.method ?? "GET").toUpperCase();
  const headers = new Headers(options?.headers);
  const isMutation = !["GET", "HEAD", "OPTIONS"].includes(method);

  if (isMutation) {
    const csrf = getCsrfToken();
    if (csrf && !headers.has("X-CSRF-Token")) {
      headers.set("X-CSRF-Token", csrf);
    }
    if (options?.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
  }

  const response = await fetch(path, {
    ...options,
    method,
    headers,
    credentials: "same-origin",
    cache: "no-store",
  });

  let payload: Envelope<T> | null = null;
  try {
    payload = (await response.json()) as Envelope<T>;
  } catch {
    /* Non-JSON error response */
  }

  if (!response.ok || !payload?.ok) {
    const err = payload?.error;
    if (response.status === 401 && !options?.skipAuthRedirect && typeof window !== "undefined") {
      if (!window.location.pathname.startsWith("/login")) {
        window.location.replace(`/login?from=${encodeURIComponent(window.location.pathname)}`);
      }
    }
    throw new ApiClientError(
      response.status,
      err?.code ?? "REQUEST_FAILED",
      err?.message ?? `Request failed (${response.status}).`,
      err?.details,
      payload?.requestId,
    );
  }

  return payload.data as T;
}

export function apiGet<T>(
  path: string,
  params?: Record<string, string | number | undefined>,
  options?: { signal?: AbortSignal },
) {
  const qs = new URLSearchParams();
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    }
  }
  const url = qs.toString() ? `${path}?${qs.toString()}` : path;
  return apiFetch<T>(url, { method: "GET", signal: options?.signal });
}

export function apiPost<T>(path: string, body?: unknown) {
  return apiFetch<T>(path, {
    method: "POST",
    body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export function apiPatch<T>(path: string, body: unknown) {
  return apiFetch<T>(path, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export function apiDelete<T>(path: string) {
  return apiFetch<T>(path, { method: "DELETE" });
}
