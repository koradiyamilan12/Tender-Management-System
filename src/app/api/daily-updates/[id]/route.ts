import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { dailyUpdates, sites, supervisors, workOrders } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { isSupervisorScoped } from "@/server/auth/permissions";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapDailyUpdate } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import { dailyUpdateInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "dailyUpdates:write");
    const { id } = await context.params;
    const body = dailyUpdateInputSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const existing = await db.select().from(dailyUpdates).where(and(eq(dailyUpdates.id, id), eq(dailyUpdates.orgId, session.user.orgId), isNull(dailyUpdates.deletedAt))).get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Daily update not found.");
    if (isSupervisorScoped(session.user.role, session.user.supervisorId) && existing.supervisorId !== session.user.supervisorId) {
      throw new ApiError(403, "FORBIDDEN", "You can only edit your own daily updates.");
    }
    const [sup, site, wo] = await Promise.all([
      db.select().from(supervisors).where(eq(supervisors.id, body.supervisorId)).get(),
      db.select().from(sites).where(eq(sites.id, body.siteId)).get(),
      body.workOrderId ? db.select().from(workOrders).where(eq(workOrders.id, body.workOrderId)).get() : Promise.resolve(null),
    ]);
    const now = new Date().toISOString();
    await db.update(dailyUpdates).set({
      reportDate: body.reportDate,
      supervisorId: sup?.id ?? existing.supervisorId,
      supervisorName: sup?.name ?? existing.supervisorName,
      siteId: site?.id ?? existing.siteId,
      siteName: site?.name ?? existing.siteName,
      workOrderId: wo?.id ?? null,
      workOrderNumber: wo?.workOrderNumber ?? null,
      workCompleted: body.workCompleted,
      progressPercent: body.progressPercent,
      workersPresent: body.workersPresent,
      materialsUsed: body.materialsUsed,
      issues: body.issues,
      nextDayPlan: body.nextDayPlan,
      safetyIncidents: body.safetyIncidents,
      status: body.status,
      revision: existing.revision + 1,
      updatedAt: now,
      updatedBy: session.user.id,
    }).where(eq(dailyUpdates.id, id));
    await appendAuditLog({ actor: session.user, action: "Daily update edited", module: "Supervisor Daily Updates", recordId: id, description: `${existing.reportId} updated.`, requestId });
    const updated = await db.select().from(dailyUpdates).where(eq(dailyUpdates.id, id)).get();
    return jsonOk({ item: mapDailyUpdate(updated!) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "daily_updates_update_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "dailyUpdates:delete");
    const { id } = await context.params;
    const db = await getDb();
    const existing = await db.select().from(dailyUpdates).where(and(eq(dailyUpdates.id, id), eq(dailyUpdates.orgId, session.user.orgId), isNull(dailyUpdates.deletedAt))).get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Daily update not found.");
    const now = new Date().toISOString();
    await db.update(dailyUpdates).set({ deletedAt: now, updatedAt: now, updatedBy: session.user.id }).where(eq(dailyUpdates.id, id));
    await appendAuditLog({ actor: session.user, action: "Record deleted", module: "Supervisor Daily Updates", recordId: id, description: `${existing.reportId} deleted.`, requestId });
    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "daily_updates_delete_error");
  }
}
