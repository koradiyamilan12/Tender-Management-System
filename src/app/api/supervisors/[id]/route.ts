import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { sites, supervisors } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapSupervisor } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import { supervisorInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "supervisors:write");
    const { id } = await context.params;
    const body = supervisorInputSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const existing = await db.select().from(supervisors).where(and(eq(supervisors.id, id), eq(supervisors.orgId, session.user.orgId), isNull(supervisors.deletedAt))).get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Supervisor not found.");
    const site = body.assignedSiteId
      ? await db.select({ id: sites.id, name: sites.name }).from(sites).where(and(eq(sites.id, body.assignedSiteId), eq(sites.orgId, session.user.orgId))).get()
      : null;
    const now = new Date().toISOString();
    await db.update(supervisors).set({
      supervisorId: body.supervisorId,
      name: body.name,
      mobile: body.mobile,
      email: body.email,
      designation: body.designation,
      assignedSiteId: site?.id ?? null,
      assignedSiteName: site?.name ?? null,
      joiningDate: body.joiningDate,
      status: body.status,
      remarks: body.remarks,
      revision: existing.revision + 1,
      updatedAt: now,
      updatedBy: session.user.id,
    }).where(and(eq(supervisors.id, id), eq(supervisors.orgId, session.user.orgId)));
    await appendAuditLog({ actor: session.user, action: "Supervisor updated", module: "Supervisors", recordId: id, description: `${body.supervisorId} updated.`, requestId });
    const updated = await db.select().from(supervisors).where(eq(supervisors.id, id)).get();
    return jsonOk({ item: mapSupervisor(updated!) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "supervisors_update_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "supervisors:delete");
    const { id } = await context.params;
    const db = await getDb();
    const existing = await db.select().from(supervisors).where(and(eq(supervisors.id, id), eq(supervisors.orgId, session.user.orgId), isNull(supervisors.deletedAt))).get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Supervisor not found.");
    const now = new Date().toISOString();
    await db.update(supervisors).set({ deletedAt: now, updatedAt: now, updatedBy: session.user.id }).where(eq(supervisors.id, id));
    await appendAuditLog({ actor: session.user, action: "Record deleted", module: "Supervisors", recordId: id, description: `${existing.supervisorId} deleted.`, requestId });
    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "supervisors_delete_error");
  }
}
