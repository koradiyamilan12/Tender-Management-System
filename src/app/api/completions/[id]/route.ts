import { and, eq, isNull } from "drizzle-orm";
import { getDb, getRawD1 } from "@/db/client";
import { tenders, workCompletions, workOrders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { prepareConditionalAuditInsert } from "@/server/repositories/audit-sql";
import { mapWorkCompletion } from "@/server/repositories/mappers";
import { getD1Changes } from "@/server/repositories/pagination";
import { appendAuditLog, buildAuditEntry } from "@/server/services/audit";
import { workCompletionInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "completions:write");
    const { id } = await context.params;
    const body = workCompletionInputSchema.parse(await parseJsonBody(request));
    const orgId = session.user.orgId;
    const db = await getDb();

    const [existingRows, tenderRows, woRows] = await db.batch([
      db
        .select({ id: workCompletions.id, revision: workCompletions.revision })
        .from(workCompletions)
        .where(
          and(
            eq(workCompletions.id, id),
            eq(workCompletions.orgId, orgId),
            isNull(workCompletions.deletedAt),
          ),
        )
        .limit(1),
      db
        .select({
          id: tenders.id,
          siteName: tenders.siteName,
          supervisorName: tenders.supervisorName,
        })
        .from(tenders)
        .where(and(eq(tenders.id, body.tenderId), eq(tenders.orgId, orgId), isNull(tenders.deletedAt)))
        .limit(1),
      db
        .select({ id: workOrders.id, tenderId: workOrders.tenderId })
        .from(workOrders)
        .where(
          and(
            eq(workOrders.id, body.workOrderId),
            eq(workOrders.orgId, orgId),
            isNull(workOrders.deletedAt),
          ),
        )
        .limit(1),
    ]);

    const existing = existingRows[0];
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Work completion not found.");
    const tender = tenderRows[0];
    if (!tender) throw new ApiError(404, "TENDER_NOT_FOUND", "Linked tender does not exist.");
    const wo = woRows[0];
    if (!wo) throw new ApiError(404, "WORK_ORDER_NOT_FOUND", "Linked work order does not exist.");
    if (wo.tenderId !== tender.id) {
      throw new ApiError(
        400,
        "WORK_ORDER_TENDER_MISMATCH",
        "The selected work order does not belong to this tender.",
      );
    }

    const expectedRev = body.expectedRevision ?? existing.revision;
    const now = new Date().toISOString();
    const updated = await db
      .update(workCompletions)
      .set({
        completionId: body.completionId,
        tenderId: tender.id,
        workOrderId: wo.id,
        workStartDate: body.workStartDate,
        actualCompletionDate: body.actualCompletionDate,
        approvedAmountPaise: rupeesToPaise(body.approvedAmount),
        description: body.description,
        inspectionDate: body.inspectionDate,
        inspectionStatus: body.inspectionStatus,
        certificateNumber: body.certificateNumber,
        certificateDate: body.certificateDate,
        status: body.status,
        remarks: body.remarks,
        revision: expectedRev + 1,
        updatedAt: now,
        updatedBy: session.user.id,
      })
      .where(
        and(
          eq(workCompletions.id, id),
          eq(workCompletions.orgId, orgId),
          eq(workCompletions.revision, expectedRev),
          isNull(workCompletions.deletedAt),
        ),
      )
      .returning()
      .get();

    if (!updated) {
      throw new ApiError(
        409,
        "REVISION_CONFLICT",
        "Work completion modified concurrently. Refresh and retry.",
      );
    }

    await appendAuditLog({
      actor: session.user,
      action: "Work Completion updated",
      module: "Work Completion",
      recordId: id,
      description: `${body.completionId} updated.`,
      requestId,
    });

    return jsonOk(
      {
        item: mapWorkCompletion(updated, {
          siteName: tender.siteName,
          supervisorName: tender.supervisorName,
        }),
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "wc_update_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "completions:delete");
    const { id } = await context.params;
    const d1 = await getRawD1();
    const now = new Date().toISOString();

    const audit = buildAuditEntry({
      actor: session.user,
      action: "Record deleted",
      module: "Work Completion",
      recordId: id,
      description: `Work completion ${id} deleted.`,
      requestId,
    });

    const results = await d1.batch([
      d1
        .prepare(
          `UPDATE work_completions
           SET deleted_at = ?, updated_at = ?, updated_by = ?, revision = revision + 1
           WHERE id = ? AND org_id = ? AND deleted_at IS NULL`,
        )
        .bind(now, now, session.user.id, id, session.user.orgId),
      prepareConditionalAuditInsert(d1, audit),
    ]);

    if (getD1Changes(results[0]) === 0) {
      throw new ApiError(404, "NOT_FOUND", "Work completion not found.");
    }

    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "wc_delete_error");
  }
}
