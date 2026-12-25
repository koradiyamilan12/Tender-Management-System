import { DEFAULT_ALLOWED_EXTENSIONS, DEFAULT_MAX_UPLOAD_BYTES } from "@/types/domain";
import { TenderFlowError } from "@/utils/errors";

const PREVIEWABLE_MIMES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
  "text/csv",
]);

export function getExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split(".");
  return parts.length > 1 ? parts.pop() ?? "" : "";
}

export function isPreviewable(mimeType: string): boolean {
  return PREVIEWABLE_MIMES.has(mimeType.toLowerCase().split(";")[0].trim());
}

export function getMaxUploadBytes(override?: number): number {
  if (override && override > 0) return override;
  const envVal =
    typeof process !== "undefined" ? process.env.NEXT_PUBLIC_MAX_UPLOAD_BYTES : undefined;
  const parsed = envVal ? Number(envVal) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_UPLOAD_BYTES;
}

export function validateFile(
  file: File,
  options?: { maxBytes?: number; allowedExtensions?: string[] },
): void {
  const maxBytes = getMaxUploadBytes(options?.maxBytes);
  const allowed = (
    options?.allowedExtensions?.length ? options.allowedExtensions : DEFAULT_ALLOWED_EXTENSIONS
  ).map((e) => e.toLowerCase().replace(/^\./, ""));

  if (file.size === 0) {
    throw new TenderFlowError(
      "VALIDATION_ERROR",
      "The selected file is empty (0 bytes).",
      "Choose a non-empty file to upload.",
      { retryable: false },
    );
  }

  if (file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new TenderFlowError(
      "FILE_TOO_LARGE",
      `File "${file.name}" exceeds the ${maxMb} MB limit.`,
      `Compress the file or adjust the upload limit in Settings (currently ${maxMb} MB).`,
      { retryable: false },
    );
  }

  const ext = getExtension(file.name);
  if (!allowed.includes(ext)) {
    throw new TenderFlowError(
      "UNSUPPORTED_MIME_TYPE",
      `File type ".${ext || "unknown"}" is not currently allowed.`,
      `Allowed formats: ${allowed.map((e) => e.toUpperCase()).join(", ")}.`,
      { retryable: false },
    );
  }
}
