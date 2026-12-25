import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import type { AppDb } from "@/db/client";
import {
  dailyUpdates,
  payments,
  sdAgreements,
  tenders,
  workCompletions,
  workOrders,
} from "@/db/schema";
import type { AppData } from "@/types/domain";

/**
 * Loads only the columns required by `buildCalendarEvents` / `buildCalendarNotifications`
 * across all 6 tables in a single Cloudflare D1 batch round-trip.
 */
export async function loadCalendarAppData(db: AppDb, orgId: string): Promise<AppData> {
  const [tRows, pRows, aRows, wRows, cRows, dRows] = await db.batch([
    db
      .select({
        id: tenders.id,
        tenderId: tenders.tenderId,
        name: tenders.name,
        department: tenders.department,
        siteName: tenders.siteName,
        supervisorName: tenders.supervisorName,
        status: tenders.status,
        workflowStage: tenders.workflowStage,
        submissionDeadline: tenders.submissionDeadline,
        openingDate: tenders.openingDate,
      })
      .from(tenders)
      .where(and(eq(tenders.orgId, orgId), isNull(tenders.deletedAt))),
    db
      .select({
        id: payments.id,
        paymentId: payments.paymentId,
        tenderId: payments.tenderId,
        tenderName: payments.tenderName,
        paymentType: payments.paymentType,
        paymentDate: payments.paymentDate,
        paymentStatus: payments.paymentStatus,
      })
      .from(payments)
      .where(and(eq(payments.orgId, orgId), isNull(payments.deletedAt))),
    db
      .select({
        id: sdAgreements.id,
        agreementNumber: sdAgreements.agreementNumber,
        tenderId: sdAgreements.tenderId,
        tenderName: sdAgreements.tenderName,
        department: sdAgreements.department,
        startDate: sdAgreements.startDate,
        endDate: sdAgreements.endDate,
        approvalStatus: sdAgreements.approvalStatus,
      })
      .from(sdAgreements)
      .where(and(eq(sdAgreements.orgId, orgId), isNull(sdAgreements.deletedAt))),
    db
      .select({
        id: workOrders.id,
        workOrderNumber: workOrders.workOrderNumber,
        tenderId: workOrders.tenderId,
        tenderName: workOrders.tenderName,
        department: workOrders.department,
        siteName: workOrders.siteName,
        supervisorName: workOrders.supervisorName,
        startDate: workOrders.startDate,
        expectedCompletionDate: workOrders.expectedCompletionDate,
        status: workOrders.status,
      })
      .from(workOrders)
      .where(and(eq(workOrders.orgId, orgId), isNull(workOrders.deletedAt))),
    db
      .select({
        id: workCompletions.id,
        completionId: workCompletions.completionId,
        tenderId: workCompletions.tenderId,
        siteName: workCompletions.siteName,
        supervisorName: workCompletions.supervisorName,
        inspectionDate: workCompletions.inspectionDate,
        inspectionStatus: workCompletions.inspectionStatus,
        certificateNumber: workCompletions.certificateNumber,
      })
      .from(workCompletions)
      .where(and(eq(workCompletions.orgId, orgId), isNull(workCompletions.deletedAt))),
    db
      .select({
        id: dailyUpdates.id,
        workOrderId: dailyUpdates.workOrderId,
        siteName: dailyUpdates.siteName,
        supervisorName: dailyUpdates.supervisorName,
        reportDate: dailyUpdates.reportDate,
        status: dailyUpdates.status,
      })
      .from(dailyUpdates)
      .where(and(eq(dailyUpdates.orgId, orgId), isNull(dailyUpdates.deletedAt))),
  ]);

  return {
    tenders: tRows as unknown as AppData["tenders"],
    bankGuarantees: [],
    approvals: [],
    payments: pRows as unknown as AppData["payments"],
    agreements: aRows as unknown as AppData["agreements"],
    workOrders: wRows as unknown as AppData["workOrders"],
    completions: cRows as unknown as AppData["completions"],
    sites: [],
    supervisors: [],
    dailyUpdates: dRows as unknown as AppData["dailyUpdates"],
    documents: [],
    notifications: [],
    auditLogs: [],
    settings: { schemaVersion: 4, sidebarCollapsed: false, theme: "light", initialized: true },
    user: null,
  };
}
