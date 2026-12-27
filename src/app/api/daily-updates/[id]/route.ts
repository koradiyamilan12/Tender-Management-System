import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, getRawD1 } from "@/db/client";
import { dailyUpdates, sites, supervisors, tenders, workOrders } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { isSupervisorScoped } from "@/server/auth/permissions";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { prepareConditionalAuditInsert } from "@/server/repositories/audit-sql";
import { mapDailyUpdate } from "@/server/repositories/mappers";
import { getD1Changes } from "@/server/repositories/pagination";
import { appendAuditLog, buildAuditEntry } from "@/server/services/audit";
import { dailyUpdateInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

/**
 * A work order inherits its site from its tender. The daily update's site must
 * match: compare tender.site_id when set, otherwise fall back to the tender's
 * free-text site name vs the selected site's name.
 */
function workOrderSiteMismatch(
  wo: { tenderSiteId: string | null; tenderSiteName: string | null },
  site: { id: string; name: string },
): boolean {
  if (wo.tenderSiteId) return wo.tenderSiteId !== site.id;
  return (wo.tenderSiteName ?? "").trim().toLowerCase() !== site.name.trim().toLowerCase();
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "dailyUpdates:write");
    const { id } = await context.params;
    const body = dailyUpdateInputSchema.parse(await parseJsonBody(request));
    const orgId = session.user.orgId;
    const db = await getDb();

    const [existingRows, supRows, siteRows, woRows] = await db.batch([
      db
        .select({
          id: dailyUpdates.id,
          revision: dailyUpdates.revision,
          supervisorId: dailyUpdates.supervisorId,
          workOrderId: dailyUpdates.workOrderId,
        })
        .from(dailyUpdates)
        .where(
          and(eq(dailyUpdates.id, id), eq(dailyUpdates.orgId, orgId), isNull(dailyUpdates.deletedAt)),
        )
        .limit(1),
      db
        .select({ id: supervisors.id, name: supervisors.name })
        .from(supervisors)
        .where(
          and(
            eq(supervisors.id, body.supervisorId),
            eq(supervisors.orgId, orgId),
            isNull(supervisors.deletedAt),
          ),
        )
        .limit(1),
      db
        .select({ id: sites.id, name: sites.name })
        .from(sites)
        .where(and(eq(sites.id, body.siteId), eq(sites.orgId, orgId), isNull(sites.deletedAt)))
        .limit(1),
      body.workOrderId
        ? db
            .select({
              id: workOrders.id,
              workOrderNumber: workOrders.workOrderNumber,
              tenderSiteId: tenders.siteId,
              tenderSiteName: tenders.siteName,
            })
            .from(workOrders)
            .innerJoin(
              tenders,
              and(eq(tenders.orgId, workOrders.orgId), eq(tenders.id, workOrders.tenderId)),
            )
            .where(
              and(
                eq(workOrders.id, body.workOrderId),
                eq(workOrders.orgId, orgId),
                isNull(workOrders.deletedAt),
              ),
            )
            .limit(1)
        : db
            .select({
              id: workOrders.id,
              workOrderNumber: workOrders.workOrderNumber,
              tenderSiteId: tenders.siteId,
              tenderSiteName: tenders.siteName,
            })
            .from(workOrders)
            .innerJoin(
              tenders,
              and(eq(tenders.orgId, workOrders.orgId), eq(tenders.id, workOrders.tenderId)),
            )
            .where(sql`0`),
    ]);

    const existing = existingRows[0];
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Daily update not found.");
    if (isSupervisorScoped(session.user.role, session.user.supervisorId)) {
      if (existing.supervisorId !== session.user.supervisorId) {
        throw new ApiError(403, "FORBIDDEN", "You can only edit your own daily updates.");
      }
      if (body.supervisorId !== session.user.supervisorId) {
        throw new ApiError(
          403,
          "FORBIDDEN",
          "Supervisors cannot reassign a daily update to another supervisor.",
        );
      }
    }
    const sup = supRows[0];
    const site = siteRows[0];
    const wo = woRows[0] ?? null;
    if (!sup || !site) {
      throw new ApiError(400, "INVALID_REFERENCE", "Choose a valid active supervisor and site.");
    }
    if (body.workOrderId && !wo && body.workOrderId !== existing.workOrderId) {
      throw new ApiError(400, "INVALID_WORK_ORDER", "Selected work order does not exist or is inactive.");
    }
    if (wo && workOrderSiteMismatch(wo, site)) {
      throw new ApiError(
        400,
        "WORK_ORDER_SITE_MISMATCH",
        "Selected work order belongs to a different site than this daily update.",
      );
    }

    const expectedRev = body.expectedRevision ?? existing.revision;
    const now = new Date().toISOString();
    const updated = await db
      .update(dailyUpdates)
      .set({
        reportDate: body.reportDate,
        supervisorId: sup.id,
        siteId: site.id,
        workOrderId: body.workOrderId ? (wo?.id ?? existing.workOrderId) : null,
        workCompleted: body.workCompleted,
        progressPercent: body.progressPercent,
        workersPresent: body.workersPresent,
        materialsUsed: body.materialsUsed,
        issues: body.issues,
        nextDayPlan: body.nextDayPlan,
        safetyIncidents: body.safetyIncidents,
        status: body.status,
        revision: expectedRev + 1,
        updatedAt: now,
        updatedBy: session.user.id,
      })
      .where(
        and(
          eq(dailyUpdates.id, id),
          eq(dailyUpdates.orgId, orgId),
          eq(dailyUpdates.revision, expectedRev),
          isNull(dailyUpdates.deletedAt),
        ),
      )
      .returning()
      .get();

    if (!updated) {
      throw new ApiError(
        409,
        "REVISION_CONFLICT",
        "Daily update modified concurrently. Refresh and retry.",
      );
    }

    await appendAuditLog({
      actor: session.user,
      action: "Daily update edited",
      module: "Supervisor Daily Updates",
      recordId: id,
      description: `${updated.reportId} updated.`,
      requestId,
    });

    return jsonOk(
      {
        item: mapDailyUpdate(updated, {
          supervisorName: sup.name,
          siteName: site.name,
          workOrderNumber: wo?.workOrderNumber ?? null,
        }),
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "daily_updates_update_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "dailyUpdates:delete");
    const { id } = await context.params;
    const d1 = await getRawD1();
    const now = new Date().toISOString();

    const audit = buildAuditEntry({
      actor: session.user,
      action: "Record deleted",
      module: "Supervisor Daily Updates",
      recordId: id,
      description: `Daily update ${id} deleted.`,
      requestId,
    });

    const results = await d1.batch([
      d1
        .prepare(
          `UPDATE daily_updates
           SET deleted_at = ?, updated_at = ?, updated_by = ?, revision = revision + 1
           WHERE id = ? AND org_id = ? AND deleted_at IS NULL`,
        )
        .bind(now, now, session.user.id, id, session.user.orgId),
      prepareConditionalAuditInsert(d1, audit),
    ]);

    if (getD1Changes(results[0]) === 0) {
      throw new ApiError(404, "NOT_FOUND", "Daily update not found.");
    }

    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "daily_updates_delete_error");
  }
}
