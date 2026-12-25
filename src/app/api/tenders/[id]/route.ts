import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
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
import { appendAuditLog } from "@/server/services/audit";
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
    const db = await getDb();

    const tender = await db
      .select()
      .from(tenders)
      .where(
        and(
          eq(tenders.id, id),
          eq(tenders.orgId, session.user.orgId),
          isNull(tenders.deletedAt),
        ),
      )
      .get();

    if (!tender) {
      throw new ApiError(404, "NOT_FOUND", "Tender not found.");
    }
    if (
      isSupervisorScoped(session.user.role, session.user.supervisorId) &&
      tender.supervisorId !== session.user.supervisorId
    ) {
      throw new ApiError(403, "FORBIDDEN", "You are not assigned to this tender.");
    }

    const url = new URL(request.url);
    const includeActivity = url.searchParams.get("includeActivity") === "1";

    const baseQueries = [
      db
        .select()
        .from(approvals)
        .where(and(eq(approvals.orgId, session.user.orgId), eq(approvals.tenderId, id)))
        .orderBy(desc(approvals.createdAt)),
      db
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.orgId, session.user.orgId),
            eq(payments.tenderId, id),
            isNull(payments.deletedAt),
          ),
        ),
      db
        .select()
        .from(sdAgreements)
        .where(
          and(
            eq(sdAgreements.orgId, session.user.orgId),
            eq(sdAgreements.tenderId, id),
            isNull(sdAgreements.deletedAt),
          ),
        ),
      db
        .select()
        .from(workOrders)
        .where(
          and(
            eq(workOrders.orgId, session.user.orgId),
            eq(workOrders.tenderId, id),
            isNull(workOrders.deletedAt),
          ),
        ),
      db
        .select()
        .from(workCompletions)
        .where(
          and(
            eq(workCompletions.orgId, session.user.orgId),
            eq(workCompletions.tenderId, id),
            isNull(workCompletions.deletedAt),
          ),
        ),
      db
        .select()
        .from(documents)
        .where(
          and(
            eq(documents.orgId, session.user.orgId),
            eq(documents.tenderId, id),
            isNull(documents.deletedAt),
          ),
        ),
    ] as const;

    const [appRows, payRows, agrRows, woRows, wcRows, docRows] =
      await db.batch(baseQueries);
    const logRows = includeActivity
      ? await db
          .select()
          .from(auditLogs)
          .where(and(eq(auditLogs.orgId, session.user.orgId), eq(auditLogs.recordId, id)))
          .orderBy(desc(auditLogs.createdAt))
          .limit(100)
          .all()
      : [];

    return jsonOk(
      {
        item: mapTender(tender),
        approvals: appRows.map(mapApproval),
        payments: payRows.map(mapPayment),
        agreements: agrRows.map(mapAgreement),
        workOrders: woRows.map(mapWorkOrder),
        completions: wcRows.map(mapWorkCompletion),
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
    const db = await getDb();

    const existing = await db
      .select()
      .from(tenders)
      .where(
        and(
          eq(tenders.id, id),
          eq(tenders.orgId, session.user.orgId),
          isNull(tenders.deletedAt),
        ),
      )
      .get();

    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Tender not found.");
    }
    if (body.expectedRevision !== undefined && body.expectedRevision !== existing.revision) {
      throw new ApiError(
        409,
        "REVISION_CONFLICT",
        "This tender was modified by another user. Refresh and try again.",
      );
    }

    if (body.tenderId !== existing.tenderId) {
      const dup = await db
        .select({ id: tenders.id })
        .from(tenders)
        .where(
          and(
            eq(tenders.orgId, session.user.orgId),
            eq(tenders.tenderId, body.tenderId),
          ),
        )
        .get();
      if (dup && dup.id !== id) {
        throw new ApiError(409, "DUPLICATE_TENDER_ID", "Another tender already uses this Tender ID.");
      }
    }

    let siteRow = null;
    if (body.siteId) {
      siteRow = await db
        .select()
        .from(sites)
        .where(and(eq(sites.id, body.siteId), eq(sites.orgId, session.user.orgId)))
        .get();
    }
    let supervisorRow = null;
    if (body.supervisorId) {
      supervisorRow = await db
        .select()
        .from(supervisors)
        .where(
          and(
            eq(supervisors.id, body.supervisorId),
            eq(supervisors.orgId, session.user.orgId),
          ),
        )
        .get();
    }

    // Critical invariant: editing a progressed tender NEVER resets its workflowStage or status.
    const canSubmitFromDraft = existing.workflowStage === "Draft" && Boolean(body.submit);
    const nextStatus = canSubmitFromDraft ? "Submitted" : existing.status;
    const nextStage = canSubmitFromDraft ? "Fee / EMD Verification" : existing.workflowStage;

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
      siteId: siteRow?.id ?? existing.siteId,
      siteName: siteRow?.name ?? body.siteName,
      siteAddress: siteRow?.address ?? existing.siteAddress,
      district: body.district,
      taluka: body.taluka,
      city: siteRow?.city ?? existing.city,
      state: siteRow?.state ?? existing.state,
      pinCode: siteRow?.pinCode ?? existing.pinCode,
      supervisorId: supervisorRow?.id ?? existing.supervisorId,
      supervisorName: supervisorRow?.name ?? body.supervisorName,
      siteContact: supervisorRow?.mobile ?? existing.siteContact,
      assignedEmployee: body.assignedEmployee,
      notes: body.notes,
      internalRemarks: body.internalRemarks,
      status: nextStatus,
      workflowStage: nextStage,
      revision: existing.revision + 1,
      updatedAt: now,
      updatedBy: session.user.id,
    };

    const refreshed = await db
      .update(tenders)
      .set(updatedValues)
      .where(and(eq(tenders.id, id), eq(tenders.orgId, session.user.orgId)))
      .returning()
      .get();

    await appendAuditLog({
      actor: session.user,
      action: canSubmitFromDraft ? "Tender submitted" : "Tender updated",
      module: "Tender Management",
      recordId: id,
      description: `${body.tenderId} was updated.`,
      requestId,
      previous: existing as unknown as Record<string, unknown>,
      next: { ...existing, ...updatedValues } as unknown as Record<string, unknown>,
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
    const db = await getDb();

    const existing = await db
      .select()
      .from(tenders)
      .where(
        and(
          eq(tenders.id, id),
          eq(tenders.orgId, session.user.orgId),
          isNull(tenders.deletedAt),
        ),
      )
      .get();

    if (!existing) {
      throw new ApiError(404, "NOT_FOUND", "Tender not found.");
    }

    const now = new Date().toISOString();
    await db
      .update(tenders)
      .set({
        deletedAt: now,
        updatedAt: now,
        updatedBy: session.user.id,
        revision: existing.revision + 1,
      })
      .where(and(eq(tenders.id, id), eq(tenders.orgId, session.user.orgId)));

    await appendAuditLog({
      actor: session.user,
      action: "Record deleted",
      module: "Tender Management",
      recordId: id,
      description: `${existing.tenderId} was deleted from the tender register.`,
      requestId,
      previous: { tenderId: existing.tenderId, name: existing.name, status: existing.status },
    });

    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "tender_delete_error");
  }
}
