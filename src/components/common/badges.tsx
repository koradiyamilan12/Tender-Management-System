"use client";

import {
  AlertCircle,
  CheckCircle2,
  Circle,
  Clock,
  Info,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { RecordStatus, SyncState } from "@/types/domain";

function statusIconFor(statusClass: string) {
  if (
    [
      "approved",
      "paid",
      "active",
      "confirmed",
      "verified",
      "on-track",
      "synced",
      "completed",
    ].includes(statusClass)
  ) {
    return <CheckCircle2 size={14} strokeWidth={2.2} aria-hidden="true" />;
  }
  if (
    [
      "pending",
      "pending-verification",
      "pending-upload",
      "queued",
      "under-review",
      "expiring-soon",
      "delayed",
      "not-paid",
    ].includes(statusClass)
  ) {
    return <Clock size={14} strokeWidth={2.2} aria-hidden="true" />;
  }
  if (
    ["rejected", "blocked", "overdue", "failed", "missing-binary"].includes(
      statusClass,
    )
  ) {
    return <XCircle size={14} strokeWidth={2.2} aria-hidden="true" />;
  }
  if (
    [
      "submitted",
      "in-progress",
      "uploading",
      "work-order",
      "released",
      "refunded",
    ].includes(statusClass)
  ) {
    return <Info size={14} strokeWidth={2.2} aria-hidden="true" />;
  }
  if (["conflict", "claimed", "expired", "on-hold"].includes(statusClass)) {
    return <AlertCircle size={14} strokeWidth={2.2} aria-hidden="true" />;
  }
  return <Circle size={12} strokeWidth={2.2} aria-hidden="true" />;
}

export function StatusBadge({ status }: { status: RecordStatus | string }) {
  const statusClass = status
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return (
    <span className={cn("badge has-icon", statusClass)}>
      {statusIconFor(statusClass)}
      <span>{status}</span>
    </span>
  );
}

export function SyncStatusBadge({
  status,
  missingBinary,
}: {
  status?: SyncState;
  missingBinary?: boolean;
}) {
  if (missingBinary) {
    return (
      <span className="badge has-icon missing-binary">
        <XCircle size={14} strokeWidth={2.2} aria-hidden="true" />
        <span>File missing</span>
      </span>
    );
  }
  switch (status) {
    case "pending":
      return (
        <span className="badge has-icon pending-upload">
          <Clock size={14} strokeWidth={2.2} aria-hidden="true" />
          <span>Upload pending</span>
        </span>
      );
    case "uploading":
      return (
        <span className="badge has-icon uploading">
          <Info size={14} strokeWidth={2.2} aria-hidden="true" />
          <span>Uploading</span>
        </span>
      );
    case "synced":
      return (
        <span className="badge has-icon synced">
          <CheckCircle2 size={14} strokeWidth={2.2} aria-hidden="true" />
          <span>File stored</span>
        </span>
      );
    case "failed":
      return (
        <span className="badge has-icon failed">
          <XCircle size={14} strokeWidth={2.2} aria-hidden="true" />
          <span>Upload failed</span>
        </span>
      );
    case "conflict":
      return (
        <span className="badge has-icon conflict">
          <AlertCircle size={14} strokeWidth={2.2} aria-hidden="true" />
          <span>Needs review</span>
        </span>
      );
    default:
      return (
        <span className="badge has-icon local-only">
          <Circle size={12} strokeWidth={2.2} aria-hidden="true" />
          <span>Record only</span>
        </span>
      );
  }
}

export function ProgressBar({
  value,
  label,
  tone = "default",
}: {
  value: number;
  label?: string;
  tone?: "default" | "success" | "warning" | "danger";
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="tf-progress-wrap">
      {label && (
        <div className="flex items-center justify-between text-[15px] text-[var(--muted-foreground)]">
          <span>{label}</span>
          <span className="tabular-nums font-semibold text-[var(--foreground)]">{pct}%</span>
        </div>
      )}
      <div
        className="tf-progress-track"
        role="progressbar"
        aria-label={label ?? "Progress"}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div
          className={cn("tf-progress-fill", tone !== "default" && tone)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
