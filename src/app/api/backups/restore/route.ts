import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import {
  approvals,
  auditLogs,
  bankGuarantees,
  dailyUpdates,
  migrationImports,
  payments,
  sdAgreements,
  sites,
  supervisors,
  tenders,
  workCompletions,
  workOrders,
} from "@/db/schema";
import { CURRENT_SCHEMA_VERSION } from "@/lib/app-info";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { buildAuditEntry } from "@/server/services/audit";

export const dynamic = "force-dynamic";

const entityTypeSchema = z.enum([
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
]);

const restoreBatchSchema = z.object({
  batchId: z.string().min(1).max(120),
  entityType: entityTypeSchema,
  schemaVersion: z.number().int().min(1).max(CURRENT_SCHEMA_VERSION).optional(),
  sourceOrgId: z.string().max(120).optional(),
  mode: z.enum(["merge", "skip-existing"]).default("skip-existing"),
  records: z.array(z.record(z.string(), z.unknown())).max(100),
});

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : v === null || v === undefined ? fallback : String(v);
}

function num(v: unknown, fallback = 0): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function moneyToPaise(raw: Record<string, unknown>, paiseKey: string, rupeeKey: string): number {
  const val =
    typeof raw[paiseKey] === "number" && Number.isFinite(raw[paiseKey])
      ? Math.round(raw[paiseKey] as number)
      : rupeesToPaise(num(raw[rupeeKey]));
  return Math.max(0, val);
}

/**
 * Idempotent, resumable, bounded-batch cloud backup restore endpoint.
 * Preserves org isolation, v1-v5 archive backward compatibility, integer-paise storage,
 * and writes each batch in minimal D1 batch round-trips instead of N+1 sequential queries.
 */
export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "backups:manage");
    const body = restoreBatchSchema.parse(await parseJsonBody(request));
    const orgId = session.user.orgId;

    if (body.sourceOrgId && body.sourceOrgId !== orgId) {
      throw new ApiError(
        403,
        "ORG_MISMATCH",
        "This backup belongs to a different organization and cannot be restored here.",
      );
    }

    const db = await getDb();
    const now = new Date().toISOString();

    const candidateIds = body.records.map((r) => str(r.id)).filter((id) => id.length > 0);
    const alreadyImported = new Set<string>();
    if (body.mode === "skip-existing" && candidateIds.length > 0) {
      const seenRows = await db
        .select({ legacyId: migrationImports.legacyId })
        .from(migrationImports)
        .where(
          and(
            eq(migrationImports.orgId, orgId),
            eq(migrationImports.entityType, body.entityType),
            eq(migrationImports.status, "imported"),
            inArray(migrationImports.legacyId, candidateIds),
          ),
        )
        .all();
      for (const row of seenRows) alreadyImported.add(row.legacyId);
    }

    const toProcess: Array<{ recordId: string; raw: Record<string, unknown> }> = [];
    let skipped = 0;
    const errors: Array<{ recordId: string; message: string }> = [];

    for (const raw of body.records) {
      const recordId = str(raw.id);
      if (!recordId) {
        errors.push({ recordId: "(missing)", message: "Record missing id field." });
        continue;
      }
      if (body.mode === "skip-existing" && alreadyImported.has(recordId)) {
        skipped += 1;
        continue;
      }
      toProcess.push({ recordId, raw });
    }

    let imported = 0;
    const buildInsertStmt = (recordId: string, raw: Record<string, unknown>) => {
      const createdAt = str(raw.createdAt, now);
      const updatedAt = str(raw.updatedAt, now);
      const rev = Math.max(1, Math.round(num(raw.revision, 1)));

      switch (body.entityType) {
        case "sites":
          return db
            .insert(sites)
            .values({
              id: recordId,
              orgId,
              siteId: str(raw.siteId, recordId),
              name: str(raw.name, "Unnamed Site"),
              department: str(raw.department, "General"),
              address: str(raw.address),
              district: str(raw.district, "Gujarat"),
              taluka: str(raw.taluka),
              city: str(raw.city),
              state: str(raw.state, "Gujarat"),
              pinCode: str(raw.pinCode),
              description: str(raw.description),
              status: str(raw.status, "Approved"),
              revision: rev,
              createdAt,
              updatedAt,
              createdBy: session.user.id,
            })
            .onConflictDoNothing();

        case "supervisors":
          return db
            .insert(supervisors)
            .values({
              id: recordId,
              orgId,
              supervisorId: str(raw.supervisorId, recordId),
              name: str(raw.name, "Supervisor"),
              mobile: str(raw.mobile, "0000000000"),
              email: str(raw.email, `${recordId}@tenderflow.local`),
              designation: str(raw.designation, "Site Supervisor"),
              assignedSiteId: raw.assignedSiteId ? str(raw.assignedSiteId) : null,
              joiningDate: str(raw.joiningDate, now.slice(0, 10)),
              status: str(raw.status, "Approved"),
              remarks: str(raw.remarks),
              revision: rev,
              createdAt,
              updatedAt,
              createdBy: session.user.id,
            })
            .onConflictDoNothing();

        case "tenders":
          return db
            .insert(tenders)
            .values({
              id: recordId,
              orgId,
              tenderId: str(raw.tenderId, recordId),
              tenderNumber: str(raw.tenderNumber, str(raw.tenderId, recordId)),
              name: str(raw.name, "Untitled Tender"),
              referenceNumber: str(raw.referenceNumber),
              department: str(raw.department, "General"),
              organization: str(raw.organization),
              category: str(raw.category, "Civil Works"),
              tenderType: str(raw.tenderType, "Open Tender"),
              description: str(raw.description),
              applicationDate: str(raw.applicationDate, now.slice(0, 10)),
              submissionDeadline: str(raw.submissionDeadline, now.slice(0, 10)),
              openingDate: str(raw.openingDate),
              amountPaise: moneyToPaise(raw, "amountPaise", "amount"),
              emdAmountPaise: moneyToPaise(raw, "emdAmountPaise", "emdAmount"),
              feeAmountPaise: moneyToPaise(raw, "feeAmountPaise", "feeAmount"),
              securityDepositPaise: moneyToPaise(raw, "securityDepositPaise", "securityDeposit"),
              validityDays: Math.min(3650, Math.max(1, Math.round(num(raw.validityDays, 120)))),
              paymentMode: str(raw.paymentMode, "NEFT"),
              financialRemarks: str(raw.financialRemarks),
              siteId: raw.siteId ? str(raw.siteId) : null,
              siteName: str(raw.siteName, "Unspecified"),
              siteAddress: str(raw.siteAddress),
              district: str(raw.district, "Gujarat"),
              taluka: str(raw.taluka),
              city: str(raw.city),
              state: str(raw.state, "Gujarat"),
              pinCode: str(raw.pinCode),
              supervisorId: raw.supervisorId ? str(raw.supervisorId) : null,
              supervisorName: str(raw.supervisorName),
              siteContact: str(raw.siteContact),
              assignedEmployee: str(raw.assignedEmployee, "Restored"),
              notes: str(raw.notes),
              internalRemarks: str(raw.internalRemarks),
              status: str(raw.status, "Draft"),
              workflowStage: str(raw.workflowStage, "Draft"),
              revision: rev,
              createdAt,
              updatedAt,
              createdBy: session.user.id,
            })
            .onConflictDoNothing();

        case "approvals":
          return db
            .insert(approvals)
            .values({
              id: recordId,
              orgId,
              tenderId: str(raw.tenderId),
              stage: str(raw.stage, "Draft"),
              previousStatus: str(raw.previousStatus, "Draft"),
              newStatus: str(raw.newStatus, "Pending"),
              changedBy: str(raw.changedBy, session.user.name),
              remarks: str(raw.remarks),
              supportingDocument: raw.supportingDocument ? str(raw.supportingDocument) : null,
              rejectionReason: raw.rejectionReason ? str(raw.rejectionReason) : null,
              createdAt,
            })
            .onConflictDoNothing();

        case "bankGuarantees": {
          const issueDate = str(raw.issueDate, now.slice(0, 10));
          const rawExpiry = str(raw.expiryDate, issueDate);
          const expiryDate = rawExpiry >= issueDate ? rawExpiry : issueDate;
          const rawClaim = str(raw.claimExpiryDate, expiryDate);
          const claimExpiryDate = rawClaim >= expiryDate ? rawClaim : expiryDate;
          return db
            .insert(bankGuarantees)
            .values({
              id: recordId,
              orgId,
              guaranteeId: str(raw.guaranteeId, recordId),
              guaranteeNumber: str(raw.guaranteeNumber, recordId),
              tenderId: str(raw.tenderId),
              guaranteeType: str(raw.guaranteeType, "Performance"),
              beneficiary: str(raw.beneficiary),
              applicant: str(raw.applicant),
              issuingBank: str(raw.issuingBank),
              bankBranch: str(raw.bankBranch),
              guaranteeAmountPaise: moneyToPaise(raw, "guaranteeAmountPaise", "guaranteeAmount"),
              currency: "INR",
              issueDate,
              expiryDate,
              claimExpiryDate,
              status: str(raw.status, "Active"),
              confirmationStatus: str(raw.confirmationStatus, "Pending"),
              remarks: str(raw.remarks),
              revision: rev,
              createdAt,
              updatedAt,
              createdBy: session.user.id,
            })
            .onConflictDoNothing();
        }

        case "payments":
          return db
            .insert(payments)
            .values({
              id: recordId,
              orgId,
              paymentId: str(raw.paymentId, recordId),
              tenderId: str(raw.tenderId),
              feeAmountPaise: moneyToPaise(raw, "feeAmountPaise", "feeAmount"),
              emdAmountPaise: moneyToPaise(raw, "emdAmountPaise", "emdAmount"),
              paymentType: str(raw.paymentType, "Combined"),
              paymentMode: str(raw.paymentMode, "NEFT"),
              transactionNumber: str(raw.transactionNumber),
              receiptNumber: str(raw.receiptNumber),
              paymentDate: str(raw.paymentDate, now.slice(0, 10)),
              bankName: str(raw.bankName),
              paymentStatus: str(raw.paymentStatus, "Pending Verification"),
              verificationStatus: str(raw.verificationStatus, "Pending"),
              verifiedBy: raw.verifiedBy ? str(raw.verifiedBy) : null,
              verificationDate: raw.verificationDate ? str(raw.verificationDate) : null,
              remarks: str(raw.remarks),
              revision: rev,
              createdAt,
              updatedAt,
              createdBy: session.user.id,
            })
            .onConflictDoNothing();

        case "agreements":
          return db
            .insert(sdAgreements)
            .values({
              id: recordId,
              orgId,
              agreementId: str(raw.agreementId, recordId),
              tenderId: str(raw.tenderId),
              agreementNumber: str(raw.agreementNumber, recordId),
              agreementDate: str(raw.agreementDate, now.slice(0, 10)),
              securityDepositPaise: moneyToPaise(raw, "securityDepositPaise", "securityDeposit"),
              startDate: str(raw.startDate, now.slice(0, 10)),
              endDate: str(raw.endDate, now.slice(0, 10)),
              contractorName: str(raw.contractorName),
              approvalStatus: str(raw.approvalStatus, "Pending"),
              remarks: str(raw.remarks),
              documentId: raw.documentId ? str(raw.documentId) : null,
              revision: rev,
              createdAt,
              updatedAt,
              createdBy: session.user.id,
            })
            .onConflictDoNothing();

        case "workOrders":
          return db
            .insert(workOrders)
            .values({
              id: recordId,
              orgId,
              workOrderId: str(raw.workOrderId, recordId),
              workOrderNumber: str(raw.workOrderNumber, recordId),
              tenderId: str(raw.tenderId),
              contractorName: str(raw.contractorName),
              orderDate: str(raw.orderDate, now.slice(0, 10)),
              startDate: str(raw.startDate, now.slice(0, 10)),
              expectedCompletionDate: str(raw.expectedCompletionDate, now.slice(0, 10)),
              amountPaise: moneyToPaise(raw, "amountPaise", "amount"),
              description: str(raw.description),
              supervisorName: str(raw.supervisorName),
              status: str(raw.status, "Not Started"),
              remarks: str(raw.remarks),
              documentId: raw.documentId ? str(raw.documentId) : null,
              revision: rev,
              createdAt,
              updatedAt,
              createdBy: session.user.id,
            })
            .onConflictDoNothing();

        case "completions":
          return db
            .insert(workCompletions)
            .values({
              id: recordId,
              orgId,
              completionId: str(raw.completionId, recordId),
              tenderId: str(raw.tenderId),
              workOrderId: str(raw.workOrderId),
              workStartDate: str(raw.workStartDate, now.slice(0, 10)),
              actualCompletionDate: str(raw.actualCompletionDate, now.slice(0, 10)),
              approvedAmountPaise: moneyToPaise(raw, "approvedAmountPaise", "approvedAmount"),
              description: str(raw.description),
              inspectionDate: str(raw.inspectionDate, now.slice(0, 10)),
              inspectionStatus: str(raw.inspectionStatus, "Pending"),
              certificateNumber: str(raw.certificateNumber),
              certificateDate: str(raw.certificateDate, now.slice(0, 10)),
              status: str(raw.status, "Under Review"),
              remarks: str(raw.remarks),
              revision: rev,
              createdAt,
              updatedAt,
              createdBy: session.user.id,
            })
            .onConflictDoNothing();

        case "dailyUpdates": {
          const st = str(raw.status, "On Track");
          const safeStatus = st === "Delayed" || st === "Blocked" ? st : "On Track";
          return db
            .insert(dailyUpdates)
            .values({
              id: recordId,
              orgId,
              reportId: str(raw.reportId, recordId),
              reportDate: str(raw.reportDate, now.slice(0, 10)),
              supervisorId: str(raw.supervisorId),
              siteId: str(raw.siteId),
              workOrderId: raw.workOrderId ? str(raw.workOrderId) : null,
              workCompleted: str(raw.workCompleted),
              progressPercent: Math.max(0, Math.min(100, Math.round(num(raw.progressPercent)))),
              workersPresent: Math.max(0, Math.round(num(raw.workersPresent))),
              materialsUsed: str(raw.materialsUsed),
              issues: str(raw.issues),
              nextDayPlan: str(raw.nextDayPlan),
              safetyIncidents: Math.max(0, Math.round(num(raw.safetyIncidents))),
              status: safeStatus,
              revision: rev,
              createdAt,
              updatedAt,
              createdBy: session.user.id,
            })
            .onConflictDoNothing();
        }
      }
    };

    const buildLedgerStmt = (
      recordId: string,
      status: "imported" | "failed",
      checksum: string | null,
      errorMessage: string | null,
    ) =>
      db
        .insert(migrationImports)
        .values({
          id: crypto.randomUUID(),
          orgId,
          batchId: body.batchId,
          entityType: body.entityType,
          legacyId: recordId,
          cloudId: recordId,
          checksum,
          status,
          errorMessage,
          importedBy: session.user.id,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [migrationImports.orgId, migrationImports.entityType, migrationImports.legacyId],
          set: { batchId: body.batchId, status, errorMessage, updatedAt: now },
        });

    // Fast path: attempt all inserts + ledger entries in bounded D1 batch chunks (25 records = 50 statements).
    // Falls back to per-record isolation ONLY for a chunk that fails a FK/CHECK constraint.
    const CHUNK_SIZE = 25;
    for (let i = 0; i < toProcess.length; i += CHUNK_SIZE) {
      const chunk = toProcess.slice(i, i + CHUNK_SIZE);
      const stmts = chunk.flatMap(({ recordId, raw }) => [
        buildInsertStmt(recordId, raw),
        buildLedgerStmt(recordId, "imported", raw.checksum ? str(raw.checksum) : null, null),
      ]);
      try {
        await db.batch(stmts as [typeof stmts[0], ...typeof stmts]);
        imported += chunk.length;
      } catch {
        for (const { recordId, raw } of chunk) {
          try {
            await db.batch([
              buildInsertStmt(recordId, raw),
              buildLedgerStmt(
                recordId,
                "imported",
                raw.checksum ? str(raw.checksum) : null,
                null,
              ),
            ]);
            imported += 1;
          } catch (recError) {
            const msg = recError instanceof Error ? recError.message.slice(0, 240) : "Restore failed";
            errors.push({ recordId, message: msg });
            await buildLedgerStmt(recordId, "failed", null, msg).catch(() => {});
          }
        }
      }
    }

    await db.insert(auditLogs).values(
      buildAuditEntry({
        actor: session.user,
        action: "Cloud backup batch restored",
        module: "Backup",
        recordId: body.batchId,
        description: `${body.entityType}: ${imported} imported, ${skipped} skipped, ${errors.length} failed.`,
        requestId,
      }),
    );

    return jsonOk(
      { batchId: body.batchId, entityType: body.entityType, imported, skipped, errors },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "backups_restore_error");
  }
}
