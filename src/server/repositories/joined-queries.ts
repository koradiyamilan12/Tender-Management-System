import "server-only";
import { and, eq, getTableColumns, sql } from "drizzle-orm";
import type { AppDb } from "@/db/client";
import {
  bankGuarantees,
  dailyUpdates,
  payments,
  sdAgreements,
  sites,
  supervisors,
  tenders,
  workCompletions,
  workOrders,
} from "@/db/schema";

/**
 * Reusable single-query tenant-scoped JOIN projections for entities whose
 * display names are normalized out of the child tables.
 */

export function selectSupervisorsWithSite(db: AppDb) {
  return db
    .select({
      row: getTableColumns(supervisors),
      assignedSiteName: sql<string | null>`${sites.name}`.as("assigned_site_name"),
    })
    .from(supervisors)
    .leftJoin(
      sites,
      and(eq(sites.orgId, supervisors.orgId), eq(sites.id, supervisors.assignedSiteId)),
    );
}

export function selectBankGuaranteesWithTender(db: AppDb) {
  return db
    .select({
      row: getTableColumns(bankGuarantees),
      tenderName: tenders.name,
    })
    .from(bankGuarantees)
    .innerJoin(
      tenders,
      and(eq(tenders.orgId, bankGuarantees.orgId), eq(tenders.id, bankGuarantees.tenderId)),
    );
}

export function selectPaymentsWithTender(db: AppDb) {
  return db
    .select({
      row: getTableColumns(payments),
      tenderName: tenders.name,
    })
    .from(payments)
    .innerJoin(
      tenders,
      and(eq(tenders.orgId, payments.orgId), eq(tenders.id, payments.tenderId)),
    );
}

export function selectAgreementsWithTender(db: AppDb) {
  return db
    .select({
      row: getTableColumns(sdAgreements),
      tenderName: tenders.name,
      department: tenders.department,
    })
    .from(sdAgreements)
    .innerJoin(
      tenders,
      and(eq(tenders.orgId, sdAgreements.orgId), eq(tenders.id, sdAgreements.tenderId)),
    );
}

export function selectWorkOrdersWithTender(db: AppDb) {
  return db
    .select({
      row: getTableColumns(workOrders),
      tenderName: tenders.name,
      department: tenders.department,
      siteName: tenders.siteName,
    })
    .from(workOrders)
    .innerJoin(
      tenders,
      and(eq(tenders.orgId, workOrders.orgId), eq(tenders.id, workOrders.tenderId)),
    );
}

export function selectWorkCompletionsWithTender(db: AppDb) {
  return db
    .select({
      row: getTableColumns(workCompletions),
      siteName: tenders.siteName,
      supervisorName: tenders.supervisorName,
    })
    .from(workCompletions)
    .innerJoin(
      tenders,
      and(eq(tenders.orgId, workCompletions.orgId), eq(tenders.id, workCompletions.tenderId)),
    );
}

export function selectDailyUpdatesWithRefs(db: AppDb) {
  return db
    .select({
      row: getTableColumns(dailyUpdates),
      supervisorName: sql<string>`${supervisors.name}`.as("supervisor_name"),
      siteName: sql<string>`${sites.name}`.as("site_name"),
      workOrderNumber: sql<string | null>`${workOrders.workOrderNumber}`.as("work_order_number"),
    })
    .from(dailyUpdates)
    .innerJoin(
      supervisors,
      and(
        eq(supervisors.orgId, dailyUpdates.orgId),
        eq(supervisors.id, dailyUpdates.supervisorId),
      ),
    )
    .innerJoin(
      sites,
      and(eq(sites.orgId, dailyUpdates.orgId), eq(sites.id, dailyUpdates.siteId)),
    )
    .leftJoin(
      workOrders,
      and(
        eq(workOrders.orgId, dailyUpdates.orgId),
        eq(workOrders.id, dailyUpdates.workOrderId),
      ),
    );
}
