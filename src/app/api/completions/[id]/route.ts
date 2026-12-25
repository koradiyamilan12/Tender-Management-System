import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { tenders, workCompletions } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapWorkCompletion } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import { workCompletionInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "completions:write");
    const { id } = await context.params;
    const body = workCompletionInputSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const existing = await db.select().from(workCompletions).where(and(eq(workCompletions.id, id), eq(workCompletions.orgId, session.user.orgId), isNull(workCompletions.deletedAt))).get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Work completion not found.");
    const tender = await db.select({ siteName: tenders.siteName, supervisorName: tenders.supervisorName }).from(tenders).where(eq(tenders.id, body.tenderId)).get();
    const now = new Date().toISOString();
    await db.update(workCompletions).set({
      completionId: body.completionId,
      tenderId: body.tenderId,
      workOrderId: body.workOrderId,
      siteName: tender?.siteName ?? existing.siteName,
      supervisorName: tender?.supervisorName ?? existing.supervisorName,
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
      revision: existing.revision + 1,
      updatedAt: now,
      updatedBy: session.user.id,
    }).where(and(eq(workCompletions.id, id), eq(workCompletions.orgId, session.user.orgId)));
    await appendAuditLog({ actor: session.user, action: "Work Completion updated", module: "Work Completion", recordId: id, description: `${body.completionId} updated.`, requestId });
    const updated = await db.select().from(workCompletions).where(eq(workCompletions.id, id)).get();
    return jsonOk({ item: mapWorkCompletion(updated!) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "wc_update_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "completions:delete");
    const { id } = await context.params;
    const db = await getDb();
    const existing = await db.select().from(workCompletions).where(and(eq(workCompletions.id, id), eq(workCompletions.orgId, session.user.orgId), isNull(workCompletions.deletedAt))).get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Work completion not found.");
    const now = new Date().toISOString();
    await db.update(workCompletions).set({ deletedAt: now, updatedAt: now, updatedBy: session.user.id }).where(eq(workCompletions.id, id));
    await appendAuditLog({ actor: session.user, action: "Record deleted", module: "Work Completion", recordId: id, description: `${existing.completionId} deleted.`, requestId });
    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "wc_delete_error");
  }
}
