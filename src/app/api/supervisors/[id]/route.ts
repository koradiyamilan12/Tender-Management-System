import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, getRawD1 } from "@/db/client";
import { sites, supervisors } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { prepareConditionalAuditInsert } from "@/server/repositories/audit-sql";
import { mapSupervisor } from "@/server/repositories/mappers";
import { getD1Changes } from "@/server/repositories/pagination";
import { appendAuditLog, buildAuditEntry } from "@/server/services/audit";
import { supervisorInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "supervisors:write");
    const { id } = await context.params;
    const body = supervisorInputSchema.parse(await parseJsonBody(request));
    const orgId = session.user.orgId;
    const db = await getDb();

    const [existingRows, siteRows] = await db.batch([
      db
        .select({
          id: supervisors.id,
          revision: supervisors.revision,
          assignedSiteId: supervisors.assignedSiteId,
        })
        .from(supervisors)
        .where(and(eq(supervisors.id, id), eq(supervisors.orgId, orgId), isNull(supervisors.deletedAt)))
        .limit(1),
      body.assignedSiteId
        ? db
            .select({ id: sites.id, name: sites.name })
            .from(sites)
            .where(and(eq(sites.id, body.assignedSiteId), eq(sites.orgId, orgId), isNull(sites.deletedAt)))
            .limit(1)
        : db.select({ id: sites.id, name: sites.name }).from(sites).where(sql`0`),
    ]);

    const existing = existingRows[0];
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Supervisor not found.");
    const site = siteRows[0] ?? null;
    if (body.assignedSiteId && !site && body.assignedSiteId !== existing.assignedSiteId) {
      throw new ApiError(400, "INVALID_SITE", "Assigned site does not exist or is inactive.");
    }

    const expectedRev = body.expectedRevision ?? existing.revision;
    const now = new Date().toISOString();
    const updated = await db
      .update(supervisors)
      .set({
        supervisorId: body.supervisorId,
        name: body.name,
        mobile: body.mobile,
        email: body.email,
        designation: body.designation,
        assignedSiteId: body.assignedSiteId ? (site?.id ?? existing.assignedSiteId) : null,
        joiningDate: body.joiningDate,
        status: body.status,
        remarks: body.remarks,
        revision: expectedRev + 1,
        updatedAt: now,
        updatedBy: session.user.id,
      })
      .where(
        and(
          eq(supervisors.id, id),
          eq(supervisors.orgId, orgId),
          eq(supervisors.revision, expectedRev),
          isNull(supervisors.deletedAt),
        ),
      )
      .returning()
      .get();

    if (!updated) {
      throw new ApiError(409, "REVISION_CONFLICT", "Supervisor modified concurrently. Refresh and retry.");
    }

    await appendAuditLog({
      actor: session.user,
      action: "Supervisor updated",
      module: "Supervisors",
      recordId: id,
      description: `${body.supervisorId} updated.`,
      requestId,
    });

    return jsonOk(
      { item: mapSupervisor(updated, { assignedSiteName: site?.name ?? null }) },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "supervisors_update_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "supervisors:delete");
    const { id } = await context.params;
    const d1 = await getRawD1();
    const now = new Date().toISOString();

    const audit = buildAuditEntry({
      actor: session.user,
      action: "Record deleted",
      module: "Supervisors",
      recordId: id,
      description: `Supervisor ${id} deleted.`,
      requestId,
    });

    const results = await d1.batch([
      d1
        .prepare(
          `UPDATE supervisors
           SET deleted_at = ?, updated_at = ?, updated_by = ?, revision = revision + 1
           WHERE id = ? AND org_id = ? AND deleted_at IS NULL`,
        )
        .bind(now, now, session.user.id, id, session.user.orgId),
      prepareConditionalAuditInsert(d1, audit),
    ]);

    if (getD1Changes(results[0]) === 0) {
      throw new ApiError(404, "NOT_FOUND", "Supervisor not found.");
    }

    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "supervisors_delete_error");
  }
}
