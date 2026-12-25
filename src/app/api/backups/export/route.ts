import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  approvals,
  auditLogs,
  backupHistory,
  bankGuarantees,
  dailyUpdates,
  documents,
  notifications,
  payments,
  sdAgreements,
  sites,
  supervisors,
  tenders,
  workCompletions,
  workOrders,
} from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk } from "@/server/http";
import {
  mapAgreement,
  mapApproval,
  mapAuditLog,
  mapBankGuarantee,
  mapDailyUpdate,
  mapDocument,
  mapNotification,
  mapPayment,
  mapSite,
  mapSupervisor,
  mapTender,
  mapWorkCompletion,
  mapWorkOrder,
} from "@/server/repositories/mappers";
import { sha256Hex } from "@/server/auth/password";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "backups:manage");
    const db = await getDb();
    const orgId = session.user.orgId;

    const [
      siteRows,
      supRows,
      tenderRows,
      bgRows,
      appRows,
      payRows,
      agrRows,
      woRows,
      wcRows,
      duRows,
      docRows,
      notifRows,
      logRows,
    ] = await db.batch([
      db.select().from(sites).where(and(eq(sites.orgId, orgId), isNull(sites.deletedAt))),
      db.select().from(supervisors).where(and(eq(supervisors.orgId, orgId), isNull(supervisors.deletedAt))),
      db.select().from(tenders).where(and(eq(tenders.orgId, orgId), isNull(tenders.deletedAt))),
      db.select().from(bankGuarantees).where(and(eq(bankGuarantees.orgId, orgId), isNull(bankGuarantees.deletedAt))),
      db.select().from(approvals).where(eq(approvals.orgId, orgId)),
      db.select().from(payments).where(and(eq(payments.orgId, orgId), isNull(payments.deletedAt))),
      db.select().from(sdAgreements).where(and(eq(sdAgreements.orgId, orgId), isNull(sdAgreements.deletedAt))),
      db.select().from(workOrders).where(and(eq(workOrders.orgId, orgId), isNull(workOrders.deletedAt))),
      db.select().from(workCompletions).where(and(eq(workCompletions.orgId, orgId), isNull(workCompletions.deletedAt))),
      db.select().from(dailyUpdates).where(and(eq(dailyUpdates.orgId, orgId), isNull(dailyUpdates.deletedAt))),
      db.select().from(documents).where(and(eq(documents.orgId, orgId), isNull(documents.deletedAt))),
      db.select().from(notifications).where(eq(notifications.orgId, orgId)),
      db.select().from(auditLogs).where(eq(auditLogs.orgId, orgId)),
    ]);

    const collections = {
      tenders: tenderRows.map(mapTender),
      bankGuarantees: bgRows.map(mapBankGuarantee),
      approvals: appRows.map(mapApproval),
      payments: payRows.map(mapPayment),
      agreements: agrRows.map(mapAgreement),
      workOrders: woRows.map(mapWorkOrder),
      completions: wcRows.map(mapWorkCompletion),
      sites: siteRows.map(mapSite),
      supervisors: supRows.map(mapSupervisor),
      dailyUpdates: duRows.map(mapDailyUpdate),
      documents: docRows.map(mapDocument),
      notifications: notifRows.map(mapNotification),
      auditLogs: logRows.map(mapAuditLog),
    };

    const collectionChecksums: Record<string, { count: number; sha256: string }> = {};
    let totalRecords = 0;
    for (const [k, list] of Object.entries(collections)) {
      collectionChecksums[k] = {
        count: list.length,
        sha256: await sha256Hex(JSON.stringify(list)),
      };
      totalRecords += list.length;
    }

    const now = new Date().toISOString();
    const backupId = `BKP-${Date.now().toString().slice(-8)}`;

    await db.insert(backupHistory).values({
      id: crypto.randomUUID(),
      orgId,
      backupId,
      kind: "local-zip",
      fileName: `tenderflow-backup-${now.slice(0, 19).replace(/[:T]/g, "-")}.zip`,
      sizeBytes: 0,
      sha256: "",
      recordCount: totalRecords,
      attachmentCount: docRows.filter((d) => d.objectKey && d.uploadStatus === "ready").length,
      schemaVersion: 4,
      appVersion: "3.0.0",
      status: "completed",
      notes: "Database snapshot exported for verified ZIP archive.",
      createdBy: session.user.id,
      createdAt: now,
      updatedAt: now,
    });

    return jsonOk(
      {
        backupId,
        orgId,
        exportedAt: now,
        schemaVersion: 4,
        appVersion: "3.0.0",
        collectionChecksums,
        collections,
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "backups_export_error");
  }
}
