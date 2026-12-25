"use client";

import {
  FileArchive,
  Moon,
  RefreshCw,
  Smartphone,
  Sun,
  Upload,
  Users,
} from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Button,
  PageHeader,
  Panel,
  ProgressBar,
  StatusBadge,
} from "@/components/common";
import { TableRowsSkeleton } from "@/components/loading/Skeletons";
import { CURRENT_SCHEMA_VERSION } from "@/lib/app-info";
import { apiGet, apiPost } from "@/lib/api/client";
import {
  BACKUP_IMPORT_ORDER,
  inspectZipBackup,
  parseLegacyJsonCollections,
} from "@/lib/backup/zip-archive";
import { useAppStore } from "@/store/useAppStore";
import type { BackupHistoryItem } from "@/types/backup";
import { saveBlob } from "@/utils/export";
import { formatErrorForUser } from "@/utils/errors";
import { dateTime, formatBytes } from "@/utils/format";

const backupKindLabels: Record<string, string> = {
  "local-zip": "Backup",
  "restore-zip": "Restore",
  "legacy-json": "JSON import",
};

export function SettingsView() {
  const user = useAppStore((s) => s.user);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const [history, setHistory] = useState<BackupHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [backupProgress, setBackupProgress] = useState<{ pct: number; label: string } | null>(null);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restoring, setRestoring] = useState(false);

  const isAdmin = user?.role === "Administrator";

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await apiGet<{ items: BackupHistoryItem[] }>("/api/backups");
      setHistory(res.items ?? []);
    } catch {
      setHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const exportCloudZip = async () => {
    try {
      setBackupProgress({ pct: 15, label: "Preparing your data…" });
      const snapshot = await apiGet<{
        backupId: string;
        orgId?: string;
        exportedAt: string;
        schemaVersion: number;
        appVersion: string;
        collectionChecksums: Record<string, { count: number; sha256: string }>;
        collections: Record<string, Array<Record<string, unknown>>>;
      }>("/api/backups/export");

      setBackupProgress({ pct: 45, label: "Preparing backup file…" });
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      for (const [key, list] of Object.entries(snapshot.collections)) {
        const fileName = key === "completions" ? "workCompletions.json" : `${key}.json`;
        zip.file(`database/${fileName}`, JSON.stringify(list, null, 2));
      }

      const docs = (snapshot.collections.documents ?? []) as Array<{
        id: string;
        documentId?: string;
        fileName?: string;
        attachmentKey?: string;
        storageState?: string;
        mimeType?: string;
        sha256?: string;
      }>;
      const attachmentsManifest: Array<Record<string, unknown>> = [];
      let fetched = 0;

      for (let i = 0; i < docs.length; i += 1) {
        const doc = docs[i];
        if (!doc.attachmentKey || doc.storageState !== "synced") continue;
        try {
          const res = await fetch(`/api/documents/${doc.id}/file?download=1`, {
            credentials: "same-origin",
            cache: "no-store",
          });
          if (!res.ok) continue;
          const buffer = await res.arrayBuffer();
          const safe = (doc.fileName ?? "file.bin").replace(/[^a-zA-Z0-9._-]+/g, "_");
          const archivePath = `attachments/${String(i + 1).padStart(3, "0")}-${safe}`;
          zip.file(archivePath, buffer);
          attachmentsManifest.push({
            id: doc.id,
            key: doc.attachmentKey,
            documentId: doc.documentId ?? doc.id,
            fileName: doc.fileName ?? safe,
            archivePath,
            mimeType: doc.mimeType ?? "application/octet-stream",
            size: buffer.byteLength,
            sha256: doc.sha256 ?? "",
          });
          fetched += 1;
        } catch {
          /* Skip unavailable object */
        }
      }

      zip.file(
        "manifest.json",
        JSON.stringify(
          {
            app: "TenderFlow",
            format: "tenderflow-zip-v1",
            schemaVersion: snapshot.schemaVersion,
            appVersion: snapshot.appVersion,
            exportedAt: snapshot.exportedAt,
            orgId: snapshot.orgId,
            includesAttachments: fetched > 0,
            collections: snapshot.collectionChecksums,
            attachments: attachmentsManifest,
          },
          null,
          2,
        ),
      );

      setBackupProgress({ pct: 85, label: "Finishing backup…" });
      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
      const stamp = snapshot.exportedAt.slice(0, 19).replace(/[:T]/g, "-");
      const outName = `tenderflow-cloud-backup-${stamp}.zip`;
      saveBlob(blob, outName);
      toast.success(`Backup downloaded (${fetched} document${fetched === 1 ? "" : "s"} included).`);
      await loadHistory();
    } catch (error) {
      toast.error(formatErrorForUser(error));
    } finally {
      setBackupProgress(null);
    }
  };

  const handleRestore = async () => {
    if (!restoreFile) return;
    setRestoring(true);
    try {
      let collections: Partial<Record<(typeof BACKUP_IMPORT_ORDER)[number], Array<Record<string, unknown>>>> = {};
      let sourceOrgId: string | undefined;
      let schemaVersion: number | undefined;

      if (restoreFile.name.toLowerCase().endsWith(".json")) {
        collections = parseLegacyJsonCollections(await restoreFile.text());
      } else {
        const verified = await inspectZipBackup(restoreFile, restoreFile.name);
        if (verified.checksumWarnings.length > 0) {
          toast.warning(
            "Some files in this backup may be damaged. Valid records will still be restored.",
          );
        }
        collections = verified.collections;
        sourceOrgId = verified.manifest.orgId;
        schemaVersion = verified.manifest.schemaVersion;
      }

      const batchId = `RST-${Date.now()}`;
      let imported = 0;
      let skipped = 0;

      for (const entityType of BACKUP_IMPORT_ORDER) {
        const list = collections[entityType] ?? [];
        for (let i = 0; i < list.length; i += 25) {
          const res = await apiPost<{ imported: number; skipped: number }>("/api/backups/restore", {
            batchId,
            entityType,
            schemaVersion,
            sourceOrgId,
            mode: "skip-existing",
            records: list.slice(i, i + 25),
          });
          imported += res.imported;
          skipped += res.skipped;
        }
      }

      bumpDataVersion();
      await apiPost("/api/backups/history", {
        backupId: batchId,
        kind: restoreFile.name.toLowerCase().endsWith(".json") ? "legacy-json" : "restore-zip",
        fileName: restoreFile.name,
        sizeBytes: restoreFile.size,
        recordCount: imported,
        attachmentCount: 0,
        schemaVersion: schemaVersion ?? CURRENT_SCHEMA_VERSION,
        notes: `Restored ${imported} new record(s), skipped ${skipped} existing.`,
      }).catch(() => {});

      toast.success(
        `Restore complete: ${imported} new record${imported === 1 ? "" : "s"} added, ${skipped} existing record${skipped === 1 ? "" : "s"} skipped.`,
      );
      setRestoreFile(null);
      await loadHistory();
    } catch (error) {
      toast.error(formatErrorForUser(error));
    } finally {
      setRestoring(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Settings & Backup"
        description="Download backups, restore data, and manage application preferences."
        actions={
          <Link className="btn secondary" href="/settings/pwa">
            <Smartphone size={18} /> App Settings
          </Link>
        }
      />

      <div className="two-column" style={{ marginTop: 0 }}>
        <Panel
          title="Backup & Restore"
          subtitle="Download a full backup of your records and documents, or restore from an earlier backup file."
        >
          {backupProgress && (
            <div style={{ marginBottom: 16 }}>
              <ProgressBar value={backupProgress.pct} label={backupProgress.label} />
            </div>
          )}

          {isAdmin ? (
            <>
              <div className="action-row">
                <Button
                  variant="primary"
                  onClick={() => void exportCloudZip()}
                  disabled={Boolean(backupProgress)}
                >
                  <FileArchive /> Download Backup
                </Button>
                <Button onClick={() => void loadHistory()}>
                  <RefreshCw /> Refresh History
                </Button>
              </div>

              <p className="small muted mt-3 mb-0">
                The backup includes all tenders, payments, documents, and activity
                records. Passwords and sign-in details are never included.
              </p>

              <div className="field mt-5">
                <label htmlFor="restore-file-input">Restore from a backup file (.zip or .json)</label>
                <input
                  id="restore-file-input"
                  className="input"
                  style={{ paddingTop: 7 }}
                  type="file"
                  accept=".zip,.json,application/zip,application/json"
                  onChange={(e) => setRestoreFile(e.currentTarget.files?.[0] ?? null)}
                />
                {restoreFile && (
                  <p className="small muted mt-1.5">
                    {restoreFile.name} · {formatBytes(restoreFile.size)}
                  </p>
                )}
                <p className="small muted mt-1.5 mb-0">
                  Existing records are never overwritten — only new records are imported.
                </p>
                <Button
                  variant="secondary"
                  className="mt-2.5"
                  disabled={!restoreFile || restoring}
                  loading={restoring}
                  onClick={() => void handleRestore()}
                >
                  <Upload /> Restore Backup
                </Button>
              </div>
            </>
          ) : (
            <div className="notice warning">
              Only administrators can download or restore backups.
            </div>
          )}
        </Panel>

        <Panel title="About This App">
          <div className="key-values">
            <div className="key-value">
              <span>Where data is stored</span>
              <strong>Secure online storage (records and documents are kept separate)</strong>
            </div>
            <div className="key-value">
              <span>Sign-in security</span>
              <strong>Secure server-side sessions</strong>
            </div>
            <div className="key-value">
              <span>Data version</span>
              <strong>{settings.schemaVersion}</strong>
            </div>
            <div className="key-value">
              <span>Currency</span>
              <strong>Indian Rupees (₹)</strong>
            </div>
          </div>

          <div className="mt-5 border-t border-[var(--border)] pt-5">
            <span className="mb-2.5 block text-[15px] font-medium text-[var(--label-color)]">
              Appearance
            </span>
            <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Color theme">
              {(
                [
                  { value: "light", label: "Light", icon: Sun },
                  { value: "dark", label: "Dark", icon: Moon },
                ] as const
              ).map(({ value, label, icon: Icon }) => {
                const active = mounted && theme === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setTheme(value);
                      updateSettings({ theme: value });
                    }}
                    className={`flex min-h-[48px] items-center justify-center gap-2 rounded-[10px] border text-[15px] font-medium transition-colors ${
                      active
                        ? "border-[var(--primary-border)] bg-[var(--surface-active)] text-[var(--foreground)]"
                        : "border-[var(--border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                    }`}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-grid one mt-4">
            <label className="remember">
              <input
                type="checkbox"
                checked={settings.sidebarCollapsed}
                onChange={(e) => updateSettings({ sidebarCollapsed: e.target.checked })}
              />
              Collapse desktop sidebar by default
            </label>
          </div>

          {isAdmin && (
            <div className="action-row mt-4 border-t border-[var(--border)] pt-4">
              <Link className="btn secondary sm" href="/settings/users">
                <Users size={16} /> Users &amp; Roles
              </Link>
            </div>
          )}
        </Panel>
      </div>

      <Panel title="Backup & Restore History" className="mt-5">
        {loadingHistory ? (
          <TableRowsSkeleton rows={4} cols={6} />
        ) : history.length ? (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Backup</th>
                  <th>Type</th>
                  <th>File Name</th>
                  <th>Records</th>
                  <th>Documents</th>
                  <th>Status</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="font-mono text-[14.5px]">{h.backupId}</td>
                    <td>{backupKindLabels[h.kind] ?? h.kind}</td>
                    <td>{h.fileName}</td>
                    <td className="tabular-nums">{h.recordCount}</td>
                    <td className="tabular-nums">{h.attachmentCount}</td>
                    <td>
                      <StatusBadge status={h.status === "completed" ? "Completed" : "Failed"} />
                    </td>
                    <td>{dateTime(h.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted py-6 text-center text-[16px]">No backup history recorded yet.</p>
        )}
      </Panel>
    </>
  );
}
