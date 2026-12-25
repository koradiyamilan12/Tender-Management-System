"use client";

import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FileText,
  IndianRupee,
  NotebookPen,
  Plus,
  ReceiptIndianRupee,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import {
  Button,
  ErrorState,
  IconButton,
  PageHeader,
  Panel,
  ProgressBar,
  StatCard,
} from "@/components/common";
import {
  ActivitySkeleton,
  DashboardSkeleton,
} from "@/components/loading/Skeletons";
import { useDashboardSummary, type DashboardSummary } from "@/hooks/useDbQueries";
import { useAppStore } from "@/store/useAppStore";
import { workflowOrder } from "@/types/domain";
import { currency, date, dateTime, fullDate } from "@/utils/format";

export function DashboardView({
  initialData,
  initialUserName,
}: {
  initialData?: DashboardSummary;
  initialUserName?: string;
}) {
  const user = useAppStore((s) => s.user);
  const { data: summary, loading, error, reload } = useDashboardSummary(initialData);

  const isAdmin = user?.role === "Administrator";
  const isViewer = user?.role === "Viewer";
  const hasLoadedOnce =
    Boolean(initialData) ||
    summary.total > 0 ||
    summary.recentActivity.length > 0 ||
    summary.nextDeadlines.length > 0 ||
    summary.stageDistribution.length > 0 ||
    !loading;
  const displayName = user?.name?.split(" ")[0] ?? initialUserName?.split(" ")[0] ?? "User";

  const workPct =
    summary.workProgress.total > 0
      ? Math.round((summary.workProgress.completed / summary.workProgress.total) * 100)
      : 0;

  const stageRows = useMemo(() => {
    const countMap = new Map(summary.stageDistribution.map((s) => [s.stage, s.count]));
    const rows = workflowOrder.map((stage) => ({
      stage,
      count: countMap.get(stage) ?? 0,
    }));
    const maxCount = Math.max(1, ...rows.map((r) => r.count));
    return { rows, maxCount };
  }, [summary.stageDistribution]);

  const paymentTotal =
    summary.paymentSummary.verifiedAmount + summary.paymentSummary.pendingAmount;
  const verifiedPct =
    paymentTotal > 0 ? Math.round((summary.paymentSummary.verifiedAmount / paymentTotal) * 100) : 0;

  if (loading && !hasLoadedOnce) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${displayName}`}
        description={
          <span suppressHydrationWarning>
            {fullDate(new Date())} · Live overview of tenders, approvals, payments and site work
          </span>
        }
        actions={
          <>
            <IconButton
              label="Refresh dashboard"
              loading={loading}
              onClick={reload}
            >
              <RefreshCw size={17} />
            </IconButton>
            {!isViewer && !isAdmin && (
              <Link className="btn primary" href="/supervisor-updates">
                <NotebookPen size={17} /> Log Site Update
              </Link>
            )}
            {isAdmin && (
              <Link className="btn primary" href="/tenders/new">
                <Plus size={17} /> Register Tender
              </Link>
            )}
          </>
        }
      />

      {error && (
        <Panel>
          <ErrorState
            title="Could not load dashboard metrics"
            message={error}
            onRetry={reload}
          />
        </Panel>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Tenders"
          value={summary.total}
          note="All tenders in the register"
          icon={<FileText size={28} />}
          tone="blue"
          href="/tenders"
          loading={loading && summary.total === 0}
        />
        <StatCard
          label="Active Tenders"
          value={summary.active}
          note={summary.overdue > 0 ? `${summary.overdue} overdue deadline${summary.overdue === 1 ? "" : "s"}` : "On track"}
          icon={<ClipboardList size={28} />}
          tone={summary.overdue > 0 ? "amber" : "blue"}
          href="/tenders"
          loading={loading && summary.total === 0}
        />
        <StatCard
          label="Pending Approvals"
          value={summary.pendingApprovals}
          note="Awaiting a decision"
          icon={<ShieldAlert size={28} />}
          tone="purple"
          href="/approvals"
          loading={loading && summary.total === 0}
        />
        <StatCard
          label="Total Tender Value"
          value={currency(summary.totalValue)}
          note="Total estimated value"
          icon={<IndianRupee size={28} />}
          tone="green"
          href="/reports"
          loading={loading && summary.total === 0}
        />
      </div>

      {/* Operational Health Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Panel
          title="Overdue Deadlines"
          subtitle="Tenders past submission date"
          actions={
            <Link
              href="/calendar"
              className="inline-flex items-center gap-1 text-[15px] font-medium text-[var(--primary)] hover:underline"
            >
              Calendar <ArrowRight size={14} />
            </Link>
          }
        >
          {summary.overdue > 0 ? (
            <div className="flex items-start gap-3 rounded-[12px] border border-[var(--danger-border)] bg-[var(--danger-soft)] p-3.5">
              <AlertTriangle size={20} className="mt-0.5 shrink-0 text-[var(--danger-fg)]" />
              <div className="min-w-0">
                <strong className="block text-[15px] font-semibold text-[var(--danger-fg)] tabular-nums">
                  {summary.overdue} tender{summary.overdue === 1 ? "" : "s"} overdue
                </strong>
                <span className="mt-0.5 block text-[14.5px] text-[var(--danger-fg)]/90">
                  Review submission status or extend deadlines.
                </span>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-[12px] border border-[var(--success-border)] bg-[var(--success-soft)] p-3.5">
              <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-[var(--success-fg)]" />
              <div className="min-w-0">
                <strong className="block text-[15px] font-semibold text-[var(--success-fg)]">
                  All tenders on schedule
                </strong>
                <span className="mt-0.5 block text-[14.5px] text-[var(--success-fg)]/90">
                  No overdue active tender deadlines right now.
                </span>
              </div>
            </div>
          )}
        </Panel>

        <Panel
          title="Financial Summary"
          subtitle="Fee & EMD payment verification"
          actions={
            <Link
              href="/payments"
              className="inline-flex items-center gap-1 text-[15px] font-medium text-[var(--primary)] hover:underline"
            >
              Payments <ArrowRight size={14} />
            </Link>
          }
        >
          <div className="space-y-3 text-[15.5px]">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[var(--muted-foreground)]">
                <ReceiptIndianRupee size={15} /> Verified ({summary.paymentSummary.verifiedCount})
              </span>
              <strong className="tabular-nums font-semibold text-[var(--success-fg)]">
                {currency(summary.paymentSummary.verifiedAmount)}
              </strong>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--muted-foreground)]">
                Pending ({summary.paymentSummary.pendingCount})
              </span>
              <strong className="tabular-nums font-semibold text-[var(--warning-fg)]">
                {currency(summary.paymentSummary.pendingAmount)}
              </strong>
            </div>
            {paymentTotal > 0 && (
              <ProgressBar
                value={verifiedPct}
                label="Verified share"
                tone={verifiedPct >= 75 ? "success" : "warning"}
              />
            )}
          </div>
        </Panel>

        <Panel
          title="Work Order Progress"
          subtitle="Execution status across sites"
          actions={
            <Link
              href="/work-orders"
              className="inline-flex items-center gap-1 text-[15px] font-medium text-[var(--primary)] hover:underline"
            >
              Orders <ArrowRight size={14} />
            </Link>
          }
        >
          <div className="space-y-3">
            <ProgressBar
              value={workPct}
              label={`${summary.workProgress.completed} of ${summary.workProgress.total} completed`}
              tone={workPct >= 70 ? "success" : "default"}
            />
            <div className="grid grid-cols-3 gap-2.5 pt-1 text-center">
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-elevated)] py-2.5">
                <strong className="block text-[18px] font-bold tabular-nums text-[var(--foreground)]">
                  {summary.workProgress.notStarted}
                </strong>
                <span className="text-[13.5px] text-[var(--muted-foreground)]">Not Started</span>
              </div>
              <div className="rounded-[10px] border border-[var(--info-border)] bg-[var(--info-soft)] py-2.5">
                <strong className="block text-[18px] font-bold tabular-nums text-[var(--info-fg)]">
                  {summary.workProgress.inProgress}
                </strong>
                <span className="text-[13.5px] text-[var(--info-fg)]">In Progress</span>
              </div>
              <div className="rounded-[10px] border border-[var(--success-border)] bg-[var(--success-soft)] py-2.5">
                <strong className="block text-[18px] font-bold tabular-nums text-[var(--success-fg)]">
                  {summary.workProgress.completed}
                </strong>
                <span className="text-[13.5px] text-[var(--success-fg)]">Completed</span>
              </div>
            </div>
          </div>
        </Panel>
      </div>

      {/* Tender Lifecycle Overview */}
      <Panel
        title="Tender Lifecycle Overview"
        subtitle="How many tenders are at each workflow stage"
        actions={
          <Link
            href="/tenders"
            className="inline-flex items-center gap-1 text-[15px] font-medium text-[var(--primary)] hover:underline"
          >
            Open register <ArrowRight size={14} />
          </Link>
        }
      >
        {summary.total === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 py-2 text-[15.5px] text-[var(--muted-foreground)]">
            <span>No tenders registered yet. Stage distribution will appear once records exist.</span>
            {isAdmin && (
              <Link href="/tenders/new">
                <Button variant="soft" size="sm">
                  <Plus size={15} /> Register first tender
                </Button>
              </Link>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-x-8 gap-y-3 md:grid-cols-2 lg:grid-cols-3">
            {stageRows.rows.map((item, idx) => {
              const widthPct = item.count > 0 ? Math.max(6, Math.round((item.count / stageRows.maxCount) * 100)) : 0;
              return (
                <div key={item.stage} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[14.5px]">
                    <span className="flex min-w-0 items-center gap-2 font-medium text-[var(--foreground)]">
                      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--muted)] text-[12.5px] font-semibold text-[var(--muted-foreground)] tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="truncate">{item.stage}</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-[var(--foreground)]">
                      {item.count}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--muted)]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${widthPct}%`,
                        background:
                          item.stage === "Closed"
                            ? "var(--success)"
                            : item.count > 0
                              ? "var(--primary)"
                              : "transparent",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      {/* Upcoming Deadlines + Recent Activity */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel
          title="Upcoming Deadlines"
          subtitle="Next tender submission dates"
          actions={
            <Link
              href="/calendar"
              className="inline-flex items-center gap-1 text-[15px] font-medium text-[var(--primary)] hover:underline"
            >
              <CalendarDays size={14} /> Full calendar
            </Link>
          }
        >
          {loading && summary.nextDeadlines.length === 0 ? (
            <ActivitySkeleton rows={4} />
          ) : summary.nextDeadlines.length > 0 ? (
            <ul className="activity-list">
              {summary.nextDeadlines.map((item) => (
                <li key={item.id}>
                  <span
                    className="activity-dot"
                    style={{
                      background:
                        item.daysLeft <= 3
                          ? "var(--destructive)"
                          : item.daysLeft <= 7
                            ? "var(--warning)"
                            : "var(--primary)",
                    }}
                  />
                  <div className="activity-copy flex-1">
                    <Link href={`/tenders/${item.id}`} className="no-underline">
                      <strong className="transition-colors hover:text-[var(--primary)]">
                        {item.name}
                      </strong>
                    </Link>
                    <span>
                      <code className="text-[13.5px]">{item.tenderId}</code> · {date(item.deadline)}
                    </span>
                  </div>
                  <span
                    className={`badge shrink-0 ${
                      item.daysLeft <= 3
                        ? "overdue"
                        : item.daysLeft <= 7
                          ? "pending"
                          : "draft"
                    }`}
                  >
                    {item.daysLeft === 0 ? "Due today" : `${item.daysLeft}d left`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted m-0 py-4 text-[15.5px]">No upcoming submission deadlines.</p>
          )}
        </Panel>

        <Panel
          title="Recent Activity"
          subtitle="Latest changes and actions recorded"
          actions={
            isAdmin ? (
              <Link
                href="/audit-logs"
                className="inline-flex items-center gap-1 text-[15px] font-medium text-[var(--primary)] hover:underline"
              >
                Activity history <ArrowRight size={14} />
              </Link>
            ) : undefined
          }
        >
          {loading && summary.recentActivity.length === 0 ? (
            <ActivitySkeleton rows={4} />
          ) : summary.recentActivity.length > 0 ? (
            <ul className="activity-list">
              {summary.recentActivity.map((log) => (
                <li key={log.id}>
                  <span className="activity-dot" />
                  <div className="activity-copy flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong>{log.action}</strong>
                      <span className="rounded-[6px] bg-[var(--muted)] px-1.5 py-0.5 text-[12.5px] font-medium text-[var(--muted-foreground)]">
                        {log.module}
                      </span>
                    </div>
                    <span>{log.description}</span>
                    <span className="text-[13.5px] text-[var(--text-muted,var(--muted-foreground))]">
                      {log.user} · {dateTime(log.createdAt)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted m-0 py-4 text-[15.5px]">No activity recorded yet.</p>
          )}
        </Panel>
      </div>
    </div>
  );
}
