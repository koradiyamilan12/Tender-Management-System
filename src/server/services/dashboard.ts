import "server-only";
import { differenceInCalendarDays, isValid, parseISO } from "date-fns";
import { and, asc, desc, eq, gte, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  approvals,
  auditLogs,
  payments,
  tenders,
  workOrders,
} from "@/db/schema";
import { paiseToRupees } from "@/lib/money";
import type { AuthenticatedSession } from "@/server/auth/session";
import { isSupervisorScoped } from "@/server/auth/permissions";
import { mapAuditLog } from "@/server/repositories/mappers";
import type { AuditLog } from "@/types/domain";

const INACTIVE_STATUSES = ["Draft", "Rejected", "Completed", "Cancelled"] as const;

export interface DashboardSummaryData {
  total: number;
  active: number;
  overdue: number;
  totalValue: number;
  pendingApprovals: number;
  nextDeadlines: Array<{
    id: string;
    name: string;
    tenderId: string;
    deadline: string;
    daysLeft: number;
  }>;
  stageDistribution: Array<{ stage: string; count: number }>;
  paymentSummary: {
    verifiedCount: number;
    pendingCount: number;
    rejectedCount: number;
    verifiedAmount: number;
    pendingAmount: number;
  };
  workProgress: {
    total: number;
    inProgress: number;
    completed: number;
    notStarted: number;
  };
  recentActivity: AuditLog[];
}

/**
 * Computes the dashboard summary for an authenticated session.
 * Shared by the /api/dashboard route and the server-rendered /dashboard page.
 */
export async function getDashboardSummary(
  session: AuthenticatedSession,
): Promise<DashboardSummaryData> {
  const db = await getDb();
  const orgId = session.user.orgId;
  const scopedSupId = isSupervisorScoped(session.user.role, session.user.supervisorId)
    ? session.user.supervisorId!
    : null;

  const tenderWhere = scopedSupId
    ? and(eq(tenders.orgId, orgId), isNull(tenders.deletedAt), eq(tenders.supervisorId, scopedSupId))
    : and(eq(tenders.orgId, orgId), isNull(tenders.deletedAt));

  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);

  // Execute all independent aggregates in a single D1 batch round-trip.
  const [
    tenderTotalsRows,
    stageAggRows,
    upcomingRows,
    pendingApprovalsRows,
    paymentAggRows,
    workAggRows,
    recentLogs,
  ] = await db.batch([
    db
      .select({
        total: sql<number>`count(*)`,
        totalValuePaise: sql<number>`coalesce(sum(${tenders.amountPaise}), 0)`,
        active: sql<number>`coalesce(sum(case when ${tenders.status} not in ('Draft','Rejected','Completed','Cancelled') then 1 else 0 end), 0)`,
        overdue: sql<number>`coalesce(sum(case when ${tenders.status} not in ('Draft','Rejected','Completed','Cancelled') and ${tenders.submissionDeadline} <> '' and ${tenders.submissionDeadline} < ${todayIso} then 1 else 0 end), 0)`,
      })
      .from(tenders)
      .where(tenderWhere),
    db
      .select({
        stage: tenders.workflowStage,
        count: sql<number>`count(*)`,
      })
      .from(tenders)
      .where(tenderWhere)
      .groupBy(tenders.workflowStage),
    db
      .select({
        id: tenders.id,
        tenderId: tenders.tenderId,
        name: tenders.name,
        submissionDeadline: tenders.submissionDeadline,
      })
      .from(tenders)
      .where(
        and(
          tenderWhere,
          notInArray(tenders.status, [...INACTIVE_STATUSES]),
          gte(tenders.submissionDeadline, todayIso),
        ),
      )
      .orderBy(asc(tenders.submissionDeadline), asc(tenders.id))
      .limit(6),
    db
      .select({ count: sql<number>`count(*)` })
      .from(approvals)
      .where(
        and(
          eq(approvals.orgId, orgId),
          inArray(approvals.newStatus, ["Pending", "Under Review"]),
        ),
      ),
    db
      .select({
        paymentStatus: payments.paymentStatus,
        count: sql<number>`count(*)`,
        totalPaise: sql<number>`coalesce(sum(${payments.feeAmountPaise} + ${payments.emdAmountPaise}), 0)`,
      })
      .from(payments)
      .where(and(eq(payments.orgId, orgId), isNull(payments.deletedAt)))
      .groupBy(payments.paymentStatus),
    db
      .select({
        status: workOrders.status,
        count: sql<number>`count(*)`,
      })
      .from(workOrders)
      .where(and(eq(workOrders.orgId, orgId), isNull(workOrders.deletedAt)))
      .groupBy(workOrders.status),
    db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.orgId, orgId))
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(8),
  ]);

  const totals = tenderTotalsRows[0] ?? { total: 0, totalValuePaise: 0, active: 0, overdue: 0 };

  const nextDeadlines = upcomingRows
    .map((t) => {
      const parsed = parseISO(t.submissionDeadline);
      if (!isValid(parsed)) return null;
      return {
        id: t.id,
        name: t.name,
        tenderId: t.tenderId,
        deadline: t.submissionDeadline,
        daysLeft: Math.max(0, differenceInCalendarDays(parsed, now)),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const paymentSummary = {
    verifiedCount: 0,
    pendingCount: 0,
    rejectedCount: 0,
    verifiedAmount: 0,
    pendingAmount: 0,
  };
  for (const row of paymentAggRows) {
    if (row.paymentStatus === "Verified") {
      paymentSummary.verifiedCount += Number(row.count);
      paymentSummary.verifiedAmount += paiseToRupees(Number(row.totalPaise));
    } else if (row.paymentStatus === "Pending Verification" || row.paymentStatus === "Paid") {
      paymentSummary.pendingCount += Number(row.count);
      paymentSummary.pendingAmount += paiseToRupees(Number(row.totalPaise));
    } else if (row.paymentStatus === "Rejected") {
      paymentSummary.rejectedCount += Number(row.count);
    }
  }

  const workProgress = {
    total: 0,
    inProgress: 0,
    completed: 0,
    notStarted: 0,
  };
  for (const row of workAggRows) {
    const cnt = Number(row.count);
    workProgress.total += cnt;
    if (row.status === "Completed") workProgress.completed += cnt;
    else if (row.status === "In Progress") workProgress.inProgress += cnt;
    else workProgress.notStarted += cnt;
  }

  return {
    total: Number(totals.total ?? 0),
    active: Number(totals.active ?? 0),
    overdue: Number(totals.overdue ?? 0),
    totalValue: paiseToRupees(Number(totals.totalValuePaise ?? 0)),
    pendingApprovals: Number(pendingApprovalsRows[0]?.count ?? 0),
    nextDeadlines,
    stageDistribution: stageAggRows.map((r) => ({ stage: r.stage, count: Number(r.count) })),
    paymentSummary,
    workProgress,
    recentActivity: recentLogs.map(mapAuditLog),
  };
}
