import { and, eq, isNull } from "drizzle-orm";
import { getDb, getRawD1 } from "@/db/client";
import { sites } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { prepareConditionalAuditInsert } from "@/server/repositories/audit-sql";
import { mapSite } from "@/server/repositories/mappers";
import { getD1Changes } from "@/server/repositories/pagination";
import { appendAuditLog, buildAuditEntry } from "@/server/services/audit";
import { siteInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "sites:write");
    const { id } = await context.params;
    const body = siteInputSchema.parse(await parseJsonBody(request));
    const orgId = session.user.orgId;
    const db = await getDb();

    const existing = await db
      .select({ id: sites.id, revision: sites.revision })
      .from(sites)
      .where(and(eq(sites.id, id), eq(sites.orgId, orgId), isNull(sites.deletedAt)))
      .get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Site not found.");

    const expectedRev = body.expectedRevision ?? existing.revision;
    const now = new Date().toISOString();
    const updated = await db
      .update(sites)
      .set({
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
        revision: expectedRev + 1,
        updatedAt: now,
        updatedBy: session.user.id,
      })
      .where(
        and(
          eq(sites.id, id),
          eq(sites.orgId, orgId),
          eq(sites.revision, expectedRev),
          isNull(sites.deletedAt),
        ),
      )
      .returning()
      .get();

    if (!updated) {
      throw new ApiError(409, "REVISION_CONFLICT", "Site modified concurrently. Refresh and retry.");
    }

    await appendAuditLog({
      actor: session.user,
      action: "Site updated",
      module: "Sites",
      recordId: id,
      description: `${body.siteId} updated.`,
      requestId,
    });

    return jsonOk({ item: mapSite(updated) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "sites_update_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "sites:delete");
    const { id } = await context.params;
    const d1 = await getRawD1();
    const now = new Date().toISOString();

    const audit = buildAuditEntry({
      actor: session.user,
      action: "Record deleted",
      module: "Sites",
      recordId: id,
      description: `Site ${id} deleted.`,
      requestId,
    });

    const results = await d1.batch([
      d1
        .prepare(
          `UPDATE sites
           SET deleted_at = ?, updated_at = ?, updated_by = ?, revision = revision + 1
           WHERE id = ? AND org_id = ? AND deleted_at IS NULL`,
        )
        .bind(now, now, session.user.id, id, session.user.orgId),
      prepareConditionalAuditInsert(d1, audit),
    ]);

    if (getD1Changes(results[0]) === 0) {
      throw new ApiError(404, "NOT_FOUND", "Site not found.");
    }

    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "sites_delete_error");
  }
}
