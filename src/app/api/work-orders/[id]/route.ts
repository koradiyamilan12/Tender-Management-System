import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { tenders, workOrders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapWorkOrder } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import { workOrderInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "workOrders:write");
    const { id } = await context.params;
    const body = workOrderInputSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const existing = await db.select().from(workOrders).where(and(eq(workOrders.id, id), eq(workOrders.orgId, session.user.orgId), isNull(workOrders.deletedAt))).get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Work order not found.");
    const tender = await db.select({ name: tenders.name, department: tenders.department, siteName: tenders.siteName }).from(tenders).where(eq(tenders.id, body.tenderId)).get();
    const now = new Date().toISOString();
    await db.update(workOrders).set({
      workOrderId: body.workOrderId,
      workOrderNumber: body.workOrderNumber,
      tenderId: body.tenderId,
      tenderName: tender?.name ?? existing.tenderName,
      department: tender?.department ?? existing.department,
      siteName: tender?.siteName ?? existing.siteName,
      contractorName: body.contractorName,
      orderDate: body.orderDate,
      startDate: body.startDate,
      expectedCompletionDate: body.expectedCompletionDate,
      amountPaise: rupeesToPaise(body.amount),
      description: body.description,
      supervisorName: body.supervisorName,
      status: body.status,
      remarks: body.remarks,
      revision: existing.revision + 1,
      updatedAt: now,
      updatedBy: session.user.id,
    }).where(and(eq(workOrders.id, id), eq(workOrders.orgId, session.user.orgId)));
    await appendAuditLog({ actor: session.user, action: "Work Order updated", module: "Work Orders", recordId: id, description: `${body.workOrderId} updated.`, requestId });
    const updated = await db.select().from(workOrders).where(eq(workOrders.id, id)).get();
    return jsonOk({ item: mapWorkOrder(updated!) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "wo_update_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "workOrders:delete");
    const { id } = await context.params;
    const db = await getDb();
    const existing = await db.select().from(workOrders).where(and(eq(workOrders.id, id), eq(workOrders.orgId, session.user.orgId), isNull(workOrders.deletedAt))).get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Work order not found.");
    const now = new Date().toISOString();
    await db.update(workOrders).set({ deletedAt: now, updatedAt: now, updatedBy: session.user.id }).where(eq(workOrders.id, id));
    await appendAuditLog({ actor: session.user, action: "Record deleted", module: "Work Orders", recordId: id, description: `${existing.workOrderId} deleted.`, requestId });
    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "wo_delete_error");
  }
}
