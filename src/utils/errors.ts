export type TenderFlowErrorCode =
  | "NETWORK_UNAVAILABLE"
  | "UPLOAD_INTERRUPTED"
  | "UPLOAD_CANCELLED"
  | "FILE_TOO_LARGE"
  | "UNSUPPORTED_MIME_TYPE"
  | "CORRUPTED_BACKUP"
  | "INVALID_BACKUP_VERSION"
  | "MISSING_ATTACHMENT"
  | "VALIDATION_ERROR"
  | "UNKNOWN";

export class TenderFlowError extends Error {
  readonly code: TenderFlowErrorCode;
  readonly actionableHint: string;
  readonly retryable: boolean;

  constructor(
    code: TenderFlowErrorCode,
    message: string,
    actionableHint?: string,
    options?: { retryable?: boolean; cause?: unknown },
  ) {
    super(message, options?.cause ? { cause: options.cause } : undefined);
    this.name = "TenderFlowError";
    this.code = code;
    this.actionableHint = actionalHintOrDefault(code, actionableHint);
    this.retryable = options?.retryable ?? (code === "NETWORK_UNAVAILABLE" || code === "UPLOAD_INTERRUPTED");
  }
}

function actionalHintOrDefault(code: TenderFlowErrorCode, hint?: string): string {
  if (hint) return hint;
  switch (code) {
    case "NETWORK_UNAVAILABLE":
      return "Check your internet connection and try again. Live records need an internet connection.";
    case "UPLOAD_INTERRUPTED":
      return "The upload was interrupted. Try uploading the file again.";
    case "UPLOAD_CANCELLED":
      return "The upload was cancelled.";
    case "FILE_TOO_LARGE":
      return "Choose a smaller file, or ask an administrator to increase the upload limit.";
    case "UNSUPPORTED_MIME_TYPE":
      return "This file type is not supported. Choose PDF, Word, Excel, CSV, JPG, PNG, WebP, or TXT.";
    case "CORRUPTED_BACKUP":
      return "This backup file could not be read. Use a backup created by TenderFlow.";
    case "INVALID_BACKUP_VERSION":
      return "This backup was created by a different version of TenderFlow and cannot be restored here.";
    case "MISSING_ATTACHMENT":
      return "The file for this document is missing. Upload the file again or restore it from a backup.";
    case "VALIDATION_ERROR":
      return "Check the highlighted fields and try again.";
    default:
      return "Something went wrong. Please try again.";
  }
}

export function normalizeError(error: unknown, fallbackCode: TenderFlowErrorCode = "UNKNOWN"): TenderFlowError {
  if (error instanceof TenderFlowError) return error;
  if (error instanceof DOMException && error.name === "AbortError") {
    return new TenderFlowError("UPLOAD_CANCELLED", "Operation was cancelled.", undefined, {
      retryable: false,
      cause: error,
    });
  }
  if (error instanceof TypeError && /fetch|network|failed to fetch/i.test(error.message)) {
    return new TenderFlowError("NETWORK_UNAVAILABLE", "Network connection failed.", undefined, {
      retryable: true,
      cause: error,
    });
  }
  const message = error instanceof Error ? error.message : "Something went wrong.";
  return new TenderFlowError(fallbackCode, message, undefined, { cause: error });
}

export function formatErrorForUser(error: unknown): string {
  const normalized = normalizeError(error);
  return `${normalized.message} ${normalized.actionableHint}`;
}
