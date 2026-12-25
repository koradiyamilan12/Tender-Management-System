import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function createRequestId(request?: Request): string {
  const incoming = request?.headers.get("x-request-id") || request?.headers.get("cf-ray");
  if (incoming && /^[a-zA-Z0-9._:-]{6,64}$/.test(incoming)) {
    return incoming;
  }
  return crypto.randomUUID();
}

export function logStructured(
  level: "info" | "warn" | "error",
  event: string,
  meta: Record<string, unknown>,
) {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...meta,
  };
  if (level === "error") console.error(JSON.stringify(payload));
  else if (level === "warn") console.warn(JSON.stringify(payload));
  else console.log(JSON.stringify(payload));
}

export function jsonOk<T>(
  data: T,
  options?: { status?: number; requestId?: string; headers?: HeadersInit },
) {
  const headers = new Headers(options?.headers);
  headers.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
  if (options?.requestId) headers.set("X-Request-Id", options.requestId);
  return NextResponse.json(
    { ok: true, data, requestId: options?.requestId },
    { status: options?.status ?? 200, headers },
  );
}

export function jsonError(
  error: unknown,
  requestId?: string,
  context?: string,
) {
  const headers = new Headers();
  headers.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
  if (requestId) headers.set("X-Request-Id", requestId);

  if (error instanceof ApiError) {
    if (error.status >= 500) {
      logStructured("error", context ?? "api_error", {
        requestId,
        code: error.code,
        status: error.status,
        message: error.message,
      });
    }
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: error.code,
          message: error.message,
          details: error.details,
        },
        requestId,
      },
      { status: error.status, headers },
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Please check the submitted fields and try again.",
          details: error.flatten(),
        },
        requestId,
      },
      { status: 400, headers },
    );
  }

  const rawMsg = error instanceof Error ? error.message : String(error);
  // Detect common SQLite / D1 constraint errors without leaking raw SQL
  if (/UNIQUE constraint failed/i.test(rawMsg)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "DUPLICATE_RECORD",
          message: "A record with that unique identifier already exists.",
        },
        requestId,
      },
      { status: 409, headers },
    );
  }
  if (/FOREIGN KEY constraint failed/i.test(rawMsg)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "REFERENCE_CONSTRAINT",
          message: "This record references a missing record or is still linked to active history.",
        },
        requestId,
      },
      { status: 409, headers },
    );
  }

  logStructured("error", context ?? "unhandled_api_error", {
    requestId,
    errorName: error instanceof Error ? error.name : "Unknown",
    message: rawMsg.slice(0, 400),
  });

  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected server error occurred. Please try again.",
      },
      requestId,
    },
    { status: 500, headers },
  );
}

export async function parseJsonBody<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
}

export function getClientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "local"
  );
}
