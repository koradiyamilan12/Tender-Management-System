import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb, getRawD1 } from "@/db/client";
import {
  approvals,
  auditLogs,
  documents,
  payments,
  sdAgreements,
  sites,
  supervisors,
  tenders,
  workCompletions,
  workOrders,
} from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { isSupervisorScoped } from "@/server/auth/permissions";
import {
  ApiError,
  createRequestId,
  jsonError,
  jsonOk,
  parseJsonBody,
} from "@/server/http";
import { prepareConditionalAuditInsert } from "@/server/repositories/audit-sql";
import {
  mapAgreement,
  mapApproval,
  mapAuditLog,
  mapDocument,
  mapPayment,
  mapTender,
  mapWorkCompletion,
  mapWorkOrder,
} from "@/server/repositories/mappers";
import { getD1Changes } from "@/server/repositories/pagination";
import { appendAuditLog, buildAuditEntry } from "@/server/services/audit";
import { tenderInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "tenders:read");
    const { id } = await context.params;
    const orgId = session.user.orgId;
    const includeActivity = new URL(request.url).searchParams.get("includeActivity") === "1";
    const db = await getDb();

    // Load tender + all related child collections (+ optional activity logs) in 1 D1 batch round-trip.
    const [tenderRows, appRows, payRows, agrRows, woRows, wcRows, docRows, logRows] =
      await db.batch([
        db
          .select()
          .from(tenders)
          .where(and(eq(tenders.id, id), eq(tenders.orgId, orgId), isNull(tenders.deletedAt)))
          .limit(1),
        db
          .select()
          .from(approvals)
          .where(and(eq(approvals.orgId, orgId), eq(approvals.tenderId, id)))
          .orderBy(desc(approvals.createdAt), desc(approvals.id)),
        db
          .select()
          .from(payments)
          .where(
            and(eq(payments.orgId, orgId), eq(payments.tenderId, id), isNull(payments.deletedAt)),
          ),
        db
          .select()
          .from(sdAgreements)
          .where(
            and(
              eq(sdAgreements.orgId, orgId),
              eq(sdAgreements.tenderId, id),
              isNull(sdAgreements.deletedAt),
            ),
          ),
        db
          .select()
          .from(workOrders)
          .where(
            and(
              eq(workOrders.orgId, orgId),
              eq(workOrders.tenderId, id),
              isNull(workOrders.deletedAt),
            ),
          ),
        db
          .select()
          .from(workCompletions)
          .where(
            and(
              eq(workCompletions.orgId, orgId),
              eq(workCompletions.tenderId, id),
              isNull(workCompletions.deletedAt),
            ),
          ),
        db
          .select()
          .from(documents)
          .where(
            and(
              eq(documents.orgId, orgId),
              eq(documents.tenderId, id),
              isNull(documents.deletedAt),
            ),
          ),
        includeActivity
          ? db
              .select()
              .from(auditLogs)
              .where(and(eq(auditLogs.orgId, orgId), eq(auditLogs.recordId, id)))
              .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
              .limit(100)
          : db.select().from(auditLogs).where(sql`0`),
      ]);

    const tender = tenderRows[0];
    if (!tender) {
      throw new ApiError(404, "NOT_FOUND", "Tender not found.");
    }
    if (
      isSupervisorScoped(session.user.role, session.user.supervisorId) &&
      tender.supervisorId !== session.user.supervisorId
    ) {
      throw new ApiError(403, "FORBIDDEN", "You are not assigned to this tender.");
    }

    return jsonOk(
      {
        item: mapTender(tender),
        approvals: appRows.map(mapApproval),
        payments: payRows.map((r) => mapPayment(r, { tenderName: tender.name })),
        agreements: agrRows.map((r) =>
          mapAgreement(r, { tenderName: tender.name, department: tender.department }),
        ),
        workOrders: woRows.map((r) =>
          mapWorkOrder(r, {
            tenderName: tender.name,
            department: tender.department,
            siteName: tender.siteName,
          }),
        ),
        completions: wcRows.map((r) =>
          mapWorkCompletion(r, {
            siteName: tender.siteName,
            supervisorName: tender.supervisorName,
          }),
        ),
        documents: docRows.map(mapDocument),
        activityLogs: logRows.map(mapAuditLog),
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "tender_detail_error");
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "tenders:write");
    const { id } = await context.params;
    const body = tenderInputSchema.parse(await parseJsonBody(request));
    const orgId = session.user.orgId;
    const db = await getDb();

    const [existingRows, siteRows, supervisorRows] = await db.batch([
      db
        .select()
        .from(tenders)
        .where(and(eq(tenders.id, id), eq(tenders.orgId, orgId), isNull(tenders.deletedAt)))
        .limit(1),
      body.siteId
        ? db
            .select({
              id: sites.id,
              name: sites.name,
              address: sites.address,
              city: sites.city,
              state: sites.state,
              pinCode: sites.pinCode,
            })
            .from(sites)
            .where(and(eq(sites.id, body.siteId), eq(sites.orgId, orgId), isNull(sites.deletedAt)))
        : db
            .select({
              id: sites.id,
              name: sites.name,
              address: sites.address,
              city: sites.city,
              state: sites.state,
              pinCode: sites.pinCode,
            })
            .from(sites)
            .where(sql`0`),
      body.supervisorId
        ? db
            .select({
              id: supervisors.id,
              name: supervisors.name,
              mobile: supervisors.mobile,
            })
            .from(supervisors)
            .where(
              and(
                eq(supervisors.id, body.supervisorId),
                eq(supervisors.orgId, orgId),
                isNull(supervisors.deletedAt),
              ),
            )
        : db
            .select({
              id: supervisors.id,
              name: supervisors.name,
              mobile: supervisors.mobile,
            })
            .from(supervisors)
            .where(sql`0`),
    ]);

    const existing = existingRows[0];
    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Tender not found.");
    }
    if (body.siteId && !siteRows[0] && body.siteId !== existing.siteId) {
      throw new ApiError(400, "INVALID_SITE", "Selected site does not exist or is inactive.");
    }
    if (
      body.supervisorId &&
      !supervisorRows[0] &&
      body.supervisorId !== existing.supervisorId
    ) {
      throw new ApiError(
        400,
        "INVALID_SUPERVISOR",
        "Selected supervisor does not exist or is inactive.",
      );
    }

    const siteRow = siteRows[0] ?? null;
    const supervisorRow = supervisorRows[0] ?? null;

    // siteId/supervisorId are nullable links: an explicit null/"" clears them,
    // while an omitted field preserves the existing link. Snapshot columns
    // (address/contact/name) follow the link only when it actually changes so
    // edits never leave stale site/supervisor details behind.
    const nextSiteId =
      body.siteId === undefined ? existing.siteId : (siteRow?.id ?? null);
    const siteChanged = nextSiteId !== existing.siteId;
    const nextSupervisorId =
      body.supervisorId === undefined
        ? existing.supervisorId
        : (supervisorRow?.id ?? null);
    const supervisorChanged = nextSupervisorId !== existing.supervisorId;

    // Critical invariant: editing a progressed tender NEVER resets its workflowStage or status.
    const canSubmitFromDraft = existing.workflowStage === "Draft" && Boolean(body.submit);
    const nextStatus = canSubmitFromDraft ? "Submitted" : existing.status;
    const nextStage = canSubmitFromDraft ? "Fee / EMD Verification" : existing.workflowStage;
    const expectedRev = body.expectedRevision ?? existing.revision;

    const now = new Date().toISOString();
    const updatedValues: Partial<typeof tenders.$inferInsert> = {
      tenderId: body.tenderId,
      tenderNumber: body.tenderNumber || existing.tenderNumber || body.tenderId,
      name: body.name,
      referenceNumber: body.referenceNumber,
      department: body.department,
      organization: body.organization || existing.organization,
      category: body.category,
      tenderType: body.tenderType,
      description: body.description,
      applicationDate: body.applicationDate,
      submissionDeadline: body.submissionDeadline,
      openingDate: body.openingDate || existing.openingDate,
      amountPaise: rupeesToPaise(body.amount),
      emdAmountPaise: rupeesToPaise(body.emdAmount),
      feeAmountPaise: rupeesToPaise(body.feeAmount),
      securityDepositPaise:
        body.securityDeposit !== undefined
          ? rupeesToPaise(body.securityDeposit)
          : existing.securityDepositPaise,
      validityDays: body.validityDays,
      paymentMode: body.paymentMode,
      financialRemarks: body.financialRemarks,
      siteId: nextSiteId,
      siteName: siteRow?.name ?? body.siteName,
      siteAddress: siteRow?.address ?? (siteChanged ? body.siteAddress : existing.siteAddress),
      district: body.district,
      taluka: body.taluka,
      city: siteRow?.city ?? (siteChanged ? body.city : existing.city),
      state: siteRow?.state ?? (siteChanged ? body.state : existing.state),
      pinCode: siteRow?.pinCode ?? (siteChanged ? body.pinCode : existing.pinCode),
      supervisorId: nextSupervisorId,
      supervisorName:
        supervisorRow?.name ??
        (supervisorChanged ? body.supervisorName : existing.supervisorName),
      siteContact:
        supervisorRow?.mobile ??
        (supervisorChanged ? body.siteContact : existing.siteContact),
      assignedEmployee: body.assignedEmployee,
      notes: body.notes,
      internalRemarks: body.internalRemarks,
      status: nextStatus,
      workflowStage: nextStage,
      revision: expectedRev + 1,
      updatedAt: now,
      updatedBy: session.user.id,
    };

    // Enforce optimistic concurrency inside SQL WHERE clause to eliminate TOCTOU races
    const refreshed = await db
      .update(tenders)
      .set(updatedValues)
      .where(
        and(
          eq(tenders.id, id),
          eq(tenders.orgId, orgId),
          eq(tenders.revision, expectedRev),
          isNull(tenders.deletedAt),
        ),
      )
      .returning()
      .get();

    if (!refreshed) {
      throw new ApiError(
        409,
        "REVISION_CONFLICT",
        "This tender was modified by another user. Refresh and try again.",
      );
    }

    await appendAuditLog({
      actor: session.user,
      action: canSubmitFromDraft ? "Tender submitted" : "Tender updated",
      module: "Tender Management",
      recordId: id,
      description: `${body.tenderId} was updated.`,
      requestId,
      previous: existing as unknown as Record<string, unknown>,
      next: refreshed as unknown as Record<string, unknown>,
    });

    return jsonOk({ item: mapTender(refreshed) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "tender_update_error");
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "tenders:delete");
    const { id } = await context.params;
    const d1 = await getRawD1();
    const now = new Date().toISOString();

    const audit = buildAuditEntry({
      actor: session.user,
      action: "Record deleted",
      module: "Tender Management",
      recordId: id,
      description: `Tender ${id} was deleted from the tender register.`,
      requestId,
    });

    // Single atomic round-trip: conditional soft-delete + audit log only if 1 row updated
    const results = await d1.batch([
      d1
        .prepare(
          `UPDATE tenders
           SET deleted_at = ?, updated_at = ?, updated_by = ?, revision = revision + 1
           WHERE id = ? AND org_id = ? AND deleted_at IS NULL`,
        )
        .bind(now, now, session.user.id, id, session.user.orgId),
      prepareConditionalAuditInsert(d1, audit),
    ]);

    if (getD1Changes(results[0]) === 0) {
      throw new ApiError(404, "NOT_FOUND", "Tender not found.");
    }

    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "tender_delete_error");
  }
}
