import "server-only";
import { ApiError } from "@/server/http";

export const CSRF_COOKIE_NAME = "tf_csrf";
export const CSRF_HEADER_NAME = "x-csrf-token";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function extractOrigin(urlStr: string | null): string | null {
  if (!urlStr) return null;
  try {
    return new URL(urlStr).origin;
  } catch {
    return null;
  }
}

function getAllowedOrigins(request: Request): Set<string> {
  const origins = new Set<string>();
  const url = new URL(request.url);
  origins.add(url.origin);

  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || url.protocol.replace(":", "");
  if (host) {
    origins.add(`${proto}://${host.trim()}`);
  }

  return origins;
}

export function assertSameOrigin(request: Request): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return;
  const allowed = getAllowedOrigins(request);
  const origin = request.headers.get("origin");
  const referer = request.headers.get("referer");

  if (origin) {
    const normalizedOrigin = extractOrigin(origin);
    if (!normalizedOrigin || !allowed.has(normalizedOrigin)) {
      throw new ApiError(403, "CSRF_ORIGIN_MISMATCH", "Cross-origin state-changing request rejected.");
    }
    return;
  }

  if (referer) {
    const refOrigin = extractOrigin(referer);
    if (refOrigin && !allowed.has(refOrigin)) {
      throw new ApiError(403, "CSRF_ORIGIN_MISMATCH", "Cross-origin referer rejected.");
    }
  }
}

export function assertCsrfToken(request: Request, expectedSessionCsrf: string): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return;
  assertSameOrigin(request);
  const provided = request.headers.get(CSRF_HEADER_NAME)?.trim();
  if (!provided || provided.length !== expectedSessionCsrf.length) {
    throw new ApiError(403, "CSRF_INVALID", "Missing or invalid CSRF token. Please refresh the page.");
  }
  let diff = 0;
  for (let i = 0; i < provided.length; i += 1) {
    diff |= provided.charCodeAt(i) ^ expectedSessionCsrf.charCodeAt(i);
  }
  if (diff !== 0) {
    throw new ApiError(403, "CSRF_INVALID", "Invalid CSRF token. Please refresh the page.");
  }
}
