import { CURRENT_SCHEMA_VERSION } from "@/lib/app-info";
import type { BackupManifest } from "@/types/backup";
import { sha256Text } from "@/utils/crypto";
import { TenderFlowError } from "@/utils/errors";

export const BACKUP_IMPORT_ORDER = [
  "sites",
  "supervisors",
  "tenders",
  "approvals",
  "bankGuarantees",
  "payments",
  "agreements",
  "workOrders",
  "completions",
  "dailyUpdates",
] as const;

export type BackupEntityKey = (typeof BACKUP_IMPORT_ORDER)[number];

const DATABASE_FILES: Array<{ key: string; file: string }> = [
  { key: "sites", file: "database/sites.json" },
  { key: "supervisors", file: "database/supervisors.json" },
  { key: "tenders", file: "database/tenders.json" },
  { key: "approvals", file: "database/approvals.json" },
  { key: "bankGuarantees", file: "database/bankGuarantees.json" },
  { key: "payments", file: "database/payments.json" },
  { key: "agreements", file: "database/agreements.json" },
  { key: "workOrders", file: "database/workOrders.json" },
  { key: "completions", file: "database/workCompletions.json" },
  { key: "dailyUpdates", file: "database/dailyUpdates.json" },
  { key: "documents", file: "database/documents.json" },
  { key: "notifications", file: "database/notifications.json" },
  { key: "auditLogs", file: "database/auditLogs.json" },
];

export interface InspectedCloudBackup {
  manifest: BackupManifest;
  collections: Partial<Record<BackupEntityKey, Array<Record<string, unknown>>>>;
  checksumWarnings: string[];
  fileName: string;
}

/**
 * Inspects and verifies a `tenderflow-zip-v1` archive purely in memory (no IndexedDB).
 * Preserves compatibility with archives produced by both D1 cloud exports and legacy versions.
 */
export async function inspectZipBackup(
  file: Blob,
  fileName: string,
): Promise<InspectedCloudBackup> {
  const { default: JSZip } = await import("jszip");
  let zip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch (error) {
    throw new TenderFlowError(
      "CORRUPTED_BACKUP",
      "The selected file is not a valid ZIP archive.",
      undefined,
      { retryable: false, cause: error },
    );
  }

  const manifestFile = zip.file("manifest.json");
  if (!manifestFile) {
    throw new TenderFlowError(
      "CORRUPTED_BACKUP",
      "manifest.json is missing from the backup archive.",
      undefined,
      { retryable: false },
    );
  }

  let manifest: BackupManifest;
  try {
    manifest = JSON.parse(await manifestFile.async("string")) as BackupManifest;
  } catch (error) {
    throw new TenderFlowError(
      "CORRUPTED_BACKUP",
      "manifest.json could not be parsed.",
      undefined,
      { retryable: false, cause: error },
    );
  }

  if (manifest.app !== "TenderFlow" || manifest.format !== "tenderflow-zip-v1") {
    throw new TenderFlowError(
      "CORRUPTED_BACKUP",
      "This ZIP archive is not a recognized TenderFlow backup.",
      undefined,
      { retryable: false },
    );
  }

  if (manifest.schemaVersion > CURRENT_SCHEMA_VERSION) {
    throw new TenderFlowError(
      "INVALID_BACKUP_VERSION",
      `Backup schema version (${manifest.schemaVersion}) is newer than this app supports (${CURRENT_SCHEMA_VERSION}).`,
      "Update TenderFlow before restoring this archive.",
      { retryable: false },
    );
  }

  const checksumWarnings: string[] = [];
  const collections: Partial<Record<BackupEntityKey, Array<Record<string, unknown>>>> = {};
  const importSet = new Set<string>(BACKUP_IMPORT_ORDER);

  for (const { key, file: path } of DATABASE_FILES) {
    const entry = zip.file(path);
    if (!entry) {
      if (key === "bankGuarantees" || key === "dailyUpdates") continue;
      checksumWarnings.push(`Missing archive file: ${path}`);
      continue;
    }

    const text = await entry.async("string");
    const expectedHash = manifest.collections?.[key]?.sha256;
    if (expectedHash) {
      const actualHash = await sha256Text(text);
      if (actualHash !== expectedHash) {
        checksumWarnings.push(`Checksum mismatch for ${path}`);
      }
    }

    try {
      const parsed = JSON.parse(text) as unknown;
      if (importSet.has(key) && Array.isArray(parsed)) {
        collections[key as BackupEntityKey] = parsed as Array<Record<string, unknown>>;
      }
    } catch (error) {
      throw new TenderFlowError(
        "CORRUPTED_BACKUP",
        `Failed to parse ${path} inside backup.`,
        undefined,
        { retryable: false, cause: error },
      );
    }
  }

  return {
    manifest,
    collections,
    checksumWarnings,
    fileName,
  };
}

/**
 * Parses a legacy JSON backup file strictly in memory for safe one-way restore into D1.
 */
export function parseLegacyJsonCollections(
  text: string,
): Partial<Record<BackupEntityKey, Array<Record<string, unknown>>>> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new TenderFlowError(
      "CORRUPTED_BACKUP",
      "The selected JSON file could not be parsed.",
      undefined,
      { retryable: false, cause: error },
    );
  }

  const root =
    parsed && typeof parsed === "object" && "data" in parsed
      ? (parsed as { data: Record<string, unknown> }).data
      : (parsed as Record<string, unknown>);

  if (!root || typeof root !== "object") {
    throw new TenderFlowError(
      "CORRUPTED_BACKUP",
      "This JSON file does not contain a valid TenderFlow backup.",
      undefined,
      { retryable: false },
    );
  }

  const out: Partial<Record<BackupEntityKey, Array<Record<string, unknown>>>> = {};
  for (const key of BACKUP_IMPORT_ORDER) {
    if (Array.isArray(root[key])) {
      out[key] = root[key] as Array<Record<string, unknown>>;
    }
  }
  return out;
}
