import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { auditLogs, sites, supervisors } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { selectSupervisorsWithSite } from "@/server/repositories/joined-queries";
import { mapSupervisor } from "@/server/repositories/mappers";
import { buildPageMeta } from "@/server/repositories/pagination";
import { buildAuditEntry } from "@/server/services/audit";
import { paginationQuerySchema, supervisorInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "supervisors:read");
    const url = new URL(request.url);
    const paging = paginationQuerySchema.parse({
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 100,
      search: url.searchParams.get("search") ?? "",
    });
    const orgId = session.user.orgId;
    const db = await getDb();

    const conditions = [eq(supervisors.orgId, orgId), isNull(supervisors.deletedAt)];
    if (paging.search.trim()) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(
        or(
          like(supervisors.supervisorId, p),
          like(supervisors.name, p),
          like(supervisors.email, p),
          like(supervisors.mobile, p),
          like(supervisors.designation, p),
        )!,
      );
    }
    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;

    const [rows, countRows] = await db.batch([
      selectSupervisorsWithSite(db)
        .where(whereClause)
        .orderBy(desc(supervisors.updatedAt), desc(supervisors.id))
        .limit(paging.pageSize)
        .offset(offset),
      db.select({ count: sql<number>`count(*)` }).from(supervisors).where(whereClause),
    ]);

    const meta = buildPageMeta(countRows[0]?.count, paging.page, paging.pageSize);
    return jsonOk(
      {
        items: rows.map((r) => mapSupervisor(r.row, { assignedSiteName: r.assignedSiteName })),
        ...meta,
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "supervisors_list_error");
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "supervisors:write");
    const body = supervisorInputSchema.parse(await parseJsonBody(request));
    const orgId = session.user.orgId;
    const db = await getDb();

    const site = body.assignedSiteId
      ? await db
          .select({ id: sites.id, name: sites.name })
          .from(sites)
          .where(and(eq(sites.id, body.assignedSiteId), eq(sites.orgId, orgId), isNull(sites.deletedAt)))
          .get()
      : null;
    if (body.assignedSiteId && !site) {
      throw new ApiError(400, "INVALID_SITE", "Assigned site does not exist or is inactive.");
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const auditEntry = buildAuditEntry({
      actor: session.user,
      action: "Supervisor created",
      module: "Supervisors",
      recordId: id,
      description: `${body.supervisorId} — ${body.name} created.`,
      requestId,
    });

    const [inserted] = await db.batch([
      db
        .insert(supervisors)
        .values({
          id,
          orgId,
          supervisorId: body.supervisorId,
          name: body.name,
          mobile: body.mobile,
          email: body.email,
          designation: body.designation,
          assignedSiteId: site?.id ?? null,
          joiningDate: body.joiningDate,
          status: body.status,
          remarks: body.remarks,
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
      { item: mapSupervisor(inserted[0], { assignedSiteName: site?.name ?? null }) },
      { status: 201, requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "supervisors_create_error");
  }
}
