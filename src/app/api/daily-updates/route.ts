import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { dailyUpdates, sites, supervisors, workOrders } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { isSupervisorScoped } from "@/server/auth/permissions";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapDailyUpdate } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import { dailyUpdateInputSchema, paginationQuerySchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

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

    const db = await getDb();
    const conditions = [eq(dailyUpdates.orgId, session.user.orgId), isNull(dailyUpdates.deletedAt)];
    if (isSupervisorScoped(session.user.role, session.user.supervisorId)) {
      conditions.push(eq(dailyUpdates.supervisorId, session.user.supervisorId!));
    } else if (supervisorId) {
      conditions.push(eq(dailyUpdates.supervisorId, supervisorId));
    }
    if (reportDate) conditions.push(eq(dailyUpdates.reportDate, reportDate));
    if (siteId) conditions.push(eq(dailyUpdates.siteId, siteId));
    if (paging.search.trim()) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(or(like(dailyUpdates.reportId, p), like(dailyUpdates.siteName, p), like(dailyUpdates.supervisorName, p), like(dailyUpdates.workCompleted, p), like(dailyUpdates.issues, p))!);
    }

    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;
    const [rows, countRow] = await Promise.all([
      db.select().from(dailyUpdates).where(whereClause).orderBy(desc(dailyUpdates.reportDate), desc(dailyUpdates.createdAt)).limit(paging.pageSize).offset(offset).all(),
      db.select({ count: sql<number>`count(*)` }).from(dailyUpdates).where(whereClause).get(),
    ]);
    const total = Number(countRow?.count ?? 0);
    return jsonOk({ items: rows.map(mapDailyUpdate), total, page: paging.page, pageSize: paging.pageSize, pageCount: Math.max(1, Math.ceil(total / paging.pageSize)) }, { requestId });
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
      throw new ApiError(403, "FORBIDDEN", "Supervisors can only submit updates under their own assignment.");
    }

    const db = await getDb();
    const [sup, site, wo] = await Promise.all([
      db.select().from(supervisors).where(and(eq(supervisors.id, body.supervisorId), eq(supervisors.orgId, session.user.orgId))).get(),
      db.select().from(sites).where(and(eq(sites.id, body.siteId), eq(sites.orgId, session.user.orgId))).get(),
      body.workOrderId ? db.select().from(workOrders).where(and(eq(workOrders.id, body.workOrderId), eq(workOrders.orgId, session.user.orgId))).get() : Promise.resolve(null),
    ]);
    if (!sup || !site) throw new ApiError(400, "INVALID_REFERENCE", "Choose a valid supervisor and site.");

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const reportId = body.reportId || `SUP-DAY-${Date.now().toString().slice(-6)}`;
    await db.insert(dailyUpdates).values({
      id,
      orgId: session.user.orgId,
      reportId,
      reportDate: body.reportDate,
      supervisorId: sup.id,
      supervisorName: sup.name,
      siteId: site.id,
      siteName: site.name,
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
      revision: 1,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: session.user.id,
      updatedBy: session.user.id,
    });
    await appendAuditLog({ actor: session.user, action: "Daily update submitted", module: "Supervisor Daily Updates", recordId: id, description: `${reportId} submitted for ${site.name}.`, requestId });
    const created = await db.select().from(dailyUpdates).where(eq(dailyUpdates.id, id)).get();
    return jsonOk({ item: mapDailyUpdate(created!) }, { status: 201, requestId });
  } catch (error) {
    return jsonError(error, requestId, "daily_updates_create_error");
  }
}
