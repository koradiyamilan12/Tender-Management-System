import "server-only";
import type { R2Bucket } from "@cloudflare/workers-types";
import { getEnv, getRuntimeVar } from "@/server/cloudflare/env";
import { ApiError } from "@/server/http";
import { DEFAULT_ALLOWED_EXTENSIONS, DEFAULT_MAX_UPLOAD_BYTES } from "@/types/domain";

const SAFE_SEGMENT = /[^a-zA-Z0-9._-]+/g;

export async function getDocumentsBucket(): Promise<R2Bucket> {
  const env = await getEnv();
  if (!env.DOCUMENTS) {
    throw new ApiError(
      503,
      "STORAGE_UNAVAILABLE",
      "Cloudflare R2 binding 'DOCUMENTS' is not configured.",
    );
  }
  return env.DOCUMENTS;
}

export async function getMaxUploadBytes(): Promise<number> {
  const raw = await getRuntimeVar("MAX_UPLOAD_BYTES");
  const parsed = raw ? Number(raw) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_UPLOAD_BYTES;
}

export function sanitizeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "file";
  const cleaned = base.replace(SAFE_SEGMENT, "_").replace(/^\.+/, "").slice(0, 120);
  return cleaned || "document.bin";
}

export function getExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split(".");
  return parts.length > 1 ? parts.pop() ?? "" : "";
}

export function buildSafeObjectKey(params: {
  orgId: string;
  documentId: string;
  fileName: string;
  prefix?: "documents" | "backups" | "imports";
}): string {
  const org = params.orgId.replace(SAFE_SEGMENT, "_").slice(0, 48) || "org";
  const id = params.documentId.replace(SAFE_SEGMENT, "_").slice(0, 64);
  const safeName = sanitizeFileName(params.fileName);
  const prefix = params.prefix ?? "documents";
  const now = new Date();
  const ym = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  return `${prefix}/${org}/${ym}/${id}-${safeName}`;
}

export function validateUploadMetadata(params: {
  fileName: string;
  sizeBytes: number;
  maxBytes: number;
  allowedExtensions?: string[];
}): void {
  const allowed = (params.allowedExtensions?.length
    ? params.allowedExtensions
    : DEFAULT_ALLOWED_EXTENSIONS
  ).map((e) => e.toLowerCase().replace(/^\./, ""));

  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    throw new ApiError(400, "EMPTY_FILE", "The selected file is empty (0 bytes).");
  }
  if (params.sizeBytes > params.maxBytes) {
    const maxMb = Math.round(params.maxBytes / (1024 * 1024));
    throw new ApiError(
      413,
      "FILE_TOO_LARGE",
      `File "${params.fileName}" exceeds the ${maxMb} MB maximum upload limit.`,
    );
  }
  const ext = getExtension(params.fileName);
  if (!ext || !allowed.includes(ext)) {
    throw new ApiError(
      415,
      "UNSUPPORTED_FILE_TYPE",
      `File type ".${ext || "unknown"}" is not allowed. Allowed: ${allowed.map((e) => e.toUpperCase()).join(", ")}.`,
    );
  }
}

export async function sha256ArrayBuffer(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeContentDisposition(
  fileName: string,
  disposition: "inline" | "attachment",
): string {
  const ascii = sanitizeFileName(fileName);
  const encoded = encodeURIComponent(fileName).replace(/['()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export const PREVIEWABLE_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
  "text/csv",
]);

export function canPreviewInline(mimeType: string): boolean {
  const base = mimeType.toLowerCase().split(";")[0].trim();
  return PREVIEWABLE_MIME_TYPES.has(base);
}
