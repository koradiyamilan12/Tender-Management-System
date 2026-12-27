import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, getRawD1 } from "@/db/client";
import { documents, tenders, workCompletions, workOrders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { prepareConditionalAuditInsert } from "@/server/repositories/audit-sql";
import { mapWorkOrder } from "@/server/repositories/mappers";
import { getD1Changes } from "@/server/repositories/pagination";
import { appendAuditLog, buildAuditEntry } from "@/server/services/audit";
import { workOrderInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "workOrders:write");
    const { id } = await context.params;
    const body = workOrderInputSchema.parse(await parseJsonBody(request));
    const orgId = session.user.orgId;
    const db = await getDb();

    const [existingRows, tenderRows, docRows, completionCountRows] = await db.batch([
      db
        .select({
          id: workOrders.id,
          revision: workOrders.revision,
          tenderId: workOrders.tenderId,
          documentId: workOrders.documentId,
        })
        .from(workOrders)
        .where(and(eq(workOrders.id, id), eq(workOrders.orgId, orgId), isNull(workOrders.deletedAt)))
        .limit(1),
      db
        .select({
          id: tenders.id,
          name: tenders.name,
          department: tenders.department,
          siteName: tenders.siteName,
        })
        .from(tenders)
        .where(and(eq(tenders.id, body.tenderId), eq(tenders.orgId, orgId), isNull(tenders.deletedAt)))
        .limit(1),
      body.documentId
        ? db
            .select({ id: documents.id })
            .from(documents)
            .where(and(eq(documents.id, body.documentId), eq(documents.orgId, orgId), isNull(documents.deletedAt)))
            .limit(1)
        : db.select({ id: documents.id }).from(documents).where(sql`0`),
      db
        .select({ count: sql<number>`count(*)` })
        .from(workCompletions)
        .where(
          and(
            eq(workCompletions.orgId, orgId),
            eq(workCompletions.workOrderId, id),
            isNull(workCompletions.deletedAt),
          ),
        ),
    ]);

    const existing = existingRows[0];
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Work order not found.");
    const tender = tenderRows[0];
    if (!tender) throw new ApiError(404, "TENDER_NOT_FOUND", "Linked tender does not exist.");
    // Re-pointing a work order to another tender would orphan its completions'
    // tender consistency, so it is only allowed while no completion references it.
    if (tender.id !== existing.tenderId && Number(completionCountRows[0]?.count ?? 0) > 0) {
      throw new ApiError(
        409,
        "WORK_ORDER_IN_USE",
        "Cannot change the tender of a work order that already has work completions.",
      );
    }
    if (body.documentId && !docRows[0] && body.documentId !== existing.documentId) {
      throw new ApiError(400, "INVALID_DOCUMENT", "Linked document does not exist or is inactive.");
    }

    const expectedRev = body.expectedRevision ?? existing.revision;
    const now = new Date().toISOString();
    const updated = await db
      .update(workOrders)
      .set({
        workOrderId: body.workOrderId,
        workOrderNumber: body.workOrderNumber,
        tenderId: tender.id,
        contractorName: body.contractorName,
        orderDate: body.orderDate,
        startDate: body.startDate,
        expectedCompletionDate: body.expectedCompletionDate,
        amountPaise: rupeesToPaise(body.amount),
        description: body.description,
        supervisorName: body.supervisorName,
        status: body.status,
        remarks: body.remarks,
        ...(body.documentId !== undefined ? { documentId: body.documentId ?? null } : {}),
        revision: expectedRev + 1,
        updatedAt: now,
        updatedBy: session.user.id,
      })
      .where(
        and(
          eq(workOrders.id, id),
          eq(workOrders.orgId, orgId),
          eq(workOrders.revision, expectedRev),
          isNull(workOrders.deletedAt),
        ),
      )
      .returning()
      .get();

    if (!updated) {
      throw new ApiError(409, "REVISION_CONFLICT", "Work order modified concurrently. Refresh and retry.");
    }

    await appendAuditLog({
      actor: session.user,
      action: "Work Order updated",
      module: "Work Orders",
      recordId: id,
      description: `${body.workOrderId} updated.`,
      requestId,
    });

    return jsonOk(
      {
        item: mapWorkOrder(updated, {
          tenderName: tender.name,
          department: tender.department,
          siteName: tender.siteName,
        }),
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "wo_update_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "workOrders:delete");
    const { id } = await context.params;
    const d1 = await getRawD1();
    const now = new Date().toISOString();

    const audit = buildAuditEntry({
      actor: session.user,
      action: "Record deleted",
      module: "Work Orders",
      recordId: id,
      description: `Work order ${id} deleted.`,
      requestId,
    });

    const results = await d1.batch([
      d1
        .prepare(
          `UPDATE work_orders
           SET deleted_at = ?, updated_at = ?, updated_by = ?, revision = revision + 1
           WHERE id = ? AND org_id = ? AND deleted_at IS NULL`,
        )
        .bind(now, now, session.user.id, id, session.user.orgId),
      prepareConditionalAuditInsert(d1, audit),
    ]);

    if (getD1Changes(results[0]) === 0) {
      throw new ApiError(404, "NOT_FOUND", "Work order not found.");
    }

    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "wo_delete_error");
  }
}
