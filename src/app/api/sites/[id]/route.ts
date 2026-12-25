import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { sites } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapSite } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import { siteInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "sites:write");
    const { id } = await context.params;
    const body = siteInputSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const existing = await db.select().from(sites).where(and(eq(sites.id, id), eq(sites.orgId, session.user.orgId), isNull(sites.deletedAt))).get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Site not found.");
    const now = new Date().toISOString();
    await db.update(sites).set({
      siteId: body.siteId,
      name: body.name,
      department: body.department,
      address: body.address,
      district: body.district,
      taluka: body.taluka,
      city: body.city,
      state: body.state,
      pinCode: body.pinCode,
      description: body.description,
      status: body.status,
      revision: existing.revision + 1,
      updatedAt: now,
      updatedBy: session.user.id,
    }).where(and(eq(sites.id, id), eq(sites.orgId, session.user.orgId)));
    await appendAuditLog({ actor: session.user, action: "Site updated", module: "Sites", recordId: id, description: `${body.siteId} updated.`, requestId });
    const updated = await db.select().from(sites).where(eq(sites.id, id)).get();
    return jsonOk({ item: mapSite(updated!) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "sites_update_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "sites:delete");
    const { id } = await context.params;
    const db = await getDb();
    const existing = await db.select().from(sites).where(and(eq(sites.id, id), eq(sites.orgId, session.user.orgId), isNull(sites.deletedAt))).get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Site not found.");
    const now = new Date().toISOString();
    await db.update(sites).set({ deletedAt: now, updatedAt: now, updatedBy: session.user.id }).where(eq(sites.id, id));
    await appendAuditLog({ actor: session.user, action: "Record deleted", module: "Sites", recordId: id, description: `${existing.siteId} deleted.`, requestId });
    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "sites_delete_error");
  }
}
