"use client";

import { AlertCircle, Check, Clock, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { workflowOrder, type Approval, type RecordStatus, type WorkflowStage } from "@/types/domain";
import { dateTime } from "@/utils/format";

export function WorkflowStepper({
  currentStage,
  status,
  approvals,
  missingReason,
}: {
  currentStage: WorkflowStage;
  status: RecordStatus;
  approvals: Approval[];
  missingReason?: string;
}) {
  const currentIndex = workflowOrder.indexOf(currentStage);

  const stageState = (stage: WorkflowStage, idx: number) => {
    const latest = [...approvals]
      .reverse()
      .find((a) => a.stage === stage);

    if (idx < currentIndex || (stage === "Closed" && status === "Completed")) {
      return { kind: "completed" as const, latest };
    }
    if (idx === currentIndex) {
      if (status === "Rejected") return { kind: "rejected" as const, latest };
      return { kind: "current" as const, latest };
    }
    return { kind: "pending" as const, latest };
  };

  return (
    <div className="raised-box rounded-[16px] border border-[var(--border)] bg-[var(--card)] p-5 shadow-[var(--shadow-xs)] sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="m-0 text-[17px] font-semibold text-[var(--foreground)]">
            Tender Lifecycle Progress
          </h3>
          <p className="m-0 mt-1 text-[15.5px] text-[var(--muted-foreground)]">
            Stage {Math.max(1, currentIndex + 1)} of {workflowOrder.length}:{" "}
            <strong className="font-semibold text-[var(--foreground)]">{currentStage}</strong>
          </p>
        </div>
        {missingReason && status !== "Completed" && currentStage !== "Closed" && (
          <div className="raised-box raised-box-warning inline-flex items-center gap-2 rounded-[8px] border border-[var(--warning-border)] bg-[var(--warning-soft)] px-3 py-2 text-[14.5px] font-medium text-[var(--warning-fg)]">
            <AlertCircle size={18} className="shrink-0" />
            <span>{missingReason}</span>
          </div>
        )}
      </div>

      {/* Desktop horizontal stepper */}
      <ol className="hidden overflow-x-auto pb-2 lg:grid lg:grid-cols-9 lg:gap-1" aria-label="Tender workflow stages">
        {workflowOrder.map((stage, idx) => {
          const { kind, latest } = stageState(stage, idx);
          return (
            <li key={stage} className="relative flex min-w-[92px] flex-col items-center text-center">
              {idx < workflowOrder.length - 1 && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute left-1/2 top-[17px] h-[2px] w-full",
                    kind === "completed" ? "bg-[var(--success)]" : "bg-[var(--border)]",
                  )}
                />
              )}
              <span
                className={cn(
                  "relative z-10 flex h-9 w-9 items-center justify-center rounded-full border-2 text-[14.5px] font-semibold transition-colors",
                  kind === "completed" &&
                    "border-[var(--success)] bg-[var(--success)] text-[var(--success-contrast)]",
                  kind === "current" &&
                    "border-[var(--primary-action)] bg-[var(--primary-action)] text-[var(--primary-foreground)] ring-4 ring-[var(--primary-soft)]",
                  kind === "rejected" &&
                    "border-[var(--destructive)] bg-[var(--destructive)] text-[var(--destructive-foreground)]",
                  kind === "pending" &&
                    "border-[var(--border-strong)] bg-[var(--card)] text-[var(--muted-foreground)]",
                )}
              >
                {kind === "completed" ? (
                  <Check size={18} strokeWidth={2.5} />
                ) : kind === "rejected" ? (
                  <X size={18} strokeWidth={2.5} />
                ) : kind === "current" ? (
                  <Clock size={16} strokeWidth={2.2} />
                ) : (
                  idx + 1
                )}
              </span>
              <span
                className={cn(
                  "mt-2.5 line-clamp-2 text-[14px] leading-snug",
                  kind === "current"
                    ? "font-semibold text-[var(--foreground)]"
                    : kind === "completed"
                      ? "font-medium text-[var(--success-fg)]"
                      : kind === "rejected"
                        ? "font-semibold text-[var(--danger-fg)]"
                        : "text-[var(--muted-foreground)]",
                )}
              >
                {stage}
              </span>
              {kind !== "pending" && (
                <span
                  className={cn(
                    "mt-0.5 text-[12.5px] font-medium",
                    kind === "completed" && "text-[var(--success-fg)]",
                    kind === "current" && "text-[var(--primary-text)]",
                    kind === "rejected" && "text-[var(--danger-fg)]",
                  )}
                >
                  {kind === "completed"
                    ? "Done"
                    : kind === "current"
                      ? "Current stage"
                      : "Needs attention"}
                </span>
              )}
              {latest && (
                <span className="mt-1 text-[13.5px] text-[var(--muted-foreground)]" title={latest.remarks}>
                  {latest.changedBy}
                </span>
              )}
            </li>
          );
        })}
      </ol>

      {/* Mobile / tablet vertical timeline */}
      <ol className="space-y-3.5 lg:hidden" aria-label="Tender workflow timeline">
        {workflowOrder.map((stage, idx) => {
          const { kind, latest } = stageState(stage, idx);
          return (
            <li key={stage} className="flex items-start gap-3">
              <span
                className={cn(
                  "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-[14.5px] font-semibold",
                  kind === "completed" &&
                    "border-[var(--success)] bg-[var(--success)] text-[var(--success-contrast)]",
                  kind === "current" &&
                    "border-[var(--primary-action)] bg-[var(--primary-action)] text-[var(--primary-foreground)]",
                  kind === "rejected" &&
                    "border-[var(--destructive)] bg-[var(--destructive)] text-[var(--destructive-foreground)]",
                  kind === "pending" &&
                    "border-[var(--border-strong)] bg-[var(--card)] text-[var(--muted-foreground)]",
                )}
              >
                {kind === "completed" ? (
                  <Check size={16} strokeWidth={2.5} />
                ) : kind === "rejected" ? (
                  <X size={16} strokeWidth={2.5} />
                ) : (
                  idx + 1
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[16px] font-medium text-[var(--foreground)]">
                    {stage}
                  </span>
                  <span className="text-[14px] capitalize text-[var(--muted-foreground)]">
                    ({kind})
                  </span>
                </div>
                {latest && (
                  <p className="m-0 mt-0.5 text-[14.5px] text-[var(--muted-foreground)]">
                    {latest.changedBy} · {dateTime(latest.createdAt)} — {latest.remarks}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
