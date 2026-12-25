export interface BackupCollectionSummary {
  count: number;
  sha256: string;
}

export interface BackupAttachmentEntry {
  documentId: string;
  id?: string;
  key?: string;
  fileName: string;
  archivePath: string;
  mimeType: string;
  size: number;
  sha256: string;
}

export interface BackupManifest {
  app: "TenderFlow";
  format: "tenderflow-zip-v1";
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  orgId?: string;
  includesAttachments: boolean;
  collections: Record<string, BackupCollectionSummary>;
  attachments: BackupAttachmentEntry[];
  manifestChecksum?: string;
}

export interface BackupHistoryItem {
  id: string;
  backupId: string;
  kind: string;
  fileName: string;
  sizeBytes: number;
  recordCount: number;
  attachmentCount: number;
  schemaVersion: number;
  status: string;
  notes: string | null;
  createdAt: string;
}
