import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { auditLogs, dailyUpdates, sites, supervisors, tenders, workOrders } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { isSupervisorScoped } from "@/server/auth/permissions";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { selectDailyUpdatesWithRefs } from "@/server/repositories/joined-queries";
import { mapDailyUpdate } from "@/server/repositories/mappers";
import { buildPageMeta } from "@/server/repositories/pagination";
import { buildAuditEntry } from "@/server/services/audit";
import { dailyUpdateInputSchema, paginationQuerySchema } from "@/server/validation/schemas";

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

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "dailyUpdates:read");
    const url = new URL(request.url);
    const paging = paginationQuerySchema.parse({
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 25,
      search: url.searchParams.get("search") ?? "",
    });
    const reportDate = url.searchParams.get("date")?.trim() || "";
    const siteId = url.searchParams.get("siteId")?.trim() || "";
    const supervisorId = url.searchParams.get("supervisorId")?.trim() || "";
    const orgId = session.user.orgId;
    const db = await getDb();

    const conditions = [eq(dailyUpdates.orgId, orgId), isNull(dailyUpdates.deletedAt)];
    if (isSupervisorScoped(session.user.role, session.user.supervisorId)) {
      conditions.push(eq(dailyUpdates.supervisorId, session.user.supervisorId!));
    } else if (supervisorId) {
      conditions.push(eq(dailyUpdates.supervisorId, supervisorId));
    }
    if (reportDate) conditions.push(eq(dailyUpdates.reportDate, reportDate));
    if (siteId) conditions.push(eq(dailyUpdates.siteId, siteId));

    const hasSearch = Boolean(paging.search.trim());
    if (hasSearch) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(
        or(
          like(dailyUpdates.reportId, p),
          like(sites.name, p),
          like(supervisors.name, p),
          like(dailyUpdates.workCompleted, p),
          like(dailyUpdates.issues, p),
        )!,
      );
    }

    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;

    const countQuery = hasSearch
      ? db
          .select({ count: sql<number>`count(*)` })
          .from(dailyUpdates)
          .innerJoin(
            supervisors,
            and(
              eq(supervisors.orgId, dailyUpdates.orgId),
              eq(supervisors.id, dailyUpdates.supervisorId),
            ),
          )
          .innerJoin(
            sites,
            and(eq(sites.orgId, dailyUpdates.orgId), eq(sites.id, dailyUpdates.siteId)),
          )
          .where(whereClause)
      : db.select({ count: sql<number>`count(*)` }).from(dailyUpdates).where(whereClause);

    const [rows, countRows] = await db.batch([
      selectDailyUpdatesWithRefs(db)
        .where(whereClause)
        .orderBy(desc(dailyUpdates.reportDate), desc(dailyUpdates.createdAt), desc(dailyUpdates.id))
        .limit(paging.pageSize)
        .offset(offset),
      countQuery,
    ]);

    const meta = buildPageMeta(countRows[0]?.count, paging.page, paging.pageSize);
    return jsonOk(
      {
        items: rows.map((r) =>
          mapDailyUpdate(r.row, {
            supervisorName: r.supervisorName,
            siteName: r.siteName,
            workOrderNumber: r.workOrderNumber,
          }),
        ),
        ...meta,
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "daily_updates_list_error");
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "dailyUpdates:write");
    const body = dailyUpdateInputSchema.parse(await parseJsonBody(request));
    if (
      isSupervisorScoped(session.user.role, session.user.supervisorId) &&
      body.supervisorId !== session.user.supervisorId
    ) {
      throw new ApiError(
        403,
        "FORBIDDEN",
        "Supervisors can only submit updates under their own assignment.",
      );
    }

    const orgId = session.user.orgId;
    const db = await getDb();

    const [supRows, siteRows, woRows] = await db.batch([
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

    const sup = supRows[0];
    const site = siteRows[0];
    const wo = woRows[0] ?? null;
    if (!sup || !site) {
      throw new ApiError(400, "INVALID_REFERENCE", "Choose a valid active supervisor and site.");
    }
    if (body.workOrderId && !wo) {
      throw new ApiError(400, "INVALID_WORK_ORDER", "Selected work order does not exist or is inactive.");
    }
    if (wo && workOrderSiteMismatch(wo, site)) {
      throw new ApiError(
        400,
        "WORK_ORDER_SITE_MISMATCH",
        "Selected work order belongs to a different site than this daily update.",
      );
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const reportId = body.reportId || `SUP-DAY-${Date.now().toString().slice(-6)}`;
    const auditEntry = buildAuditEntry({
      actor: session.user,
      action: "Daily update submitted",
      module: "Supervisor Daily Updates",
      recordId: id,
      description: `${reportId} submitted for ${site.name}.`,
      requestId,
    });

    const [inserted] = await db.batch([
      db
        .insert(dailyUpdates)
        .values({
          id,
          orgId,
          reportId,
          reportDate: body.reportDate,
          supervisorId: sup.id,
          siteId: site.id,
          workOrderId: wo?.id ?? null,
          workCompleted: body.workCompleted,
          progressPercent: body.progressPercent,
          workersPresent: body.workersPresent,
          materialsUsed: body.materialsUsed,
          issues: body.issues,
          nextDayPlan: body.nextDayPlan,
          safetyIncidents: body.safetyIncidents,
          status: body.status,
          revision: 1,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
          createdBy: session.user.id,
          updatedBy: session.user.id,
        })
        .returning(),
      db.insert(auditLogs).values(auditEntry),
    ]);

    return jsonOk(
      {
        item: mapDailyUpdate(inserted[0], {
          supervisorName: sup.name,
          siteName: site.name,
          workOrderNumber: wo?.workOrderNumber ?? null,
        }),
      },
      { status: 201, requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "daily_updates_create_error");
  }
}
