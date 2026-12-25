import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { sites, supervisors } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapSupervisor } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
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
    const db = await getDb();
    const conditions = [eq(supervisors.orgId, session.user.orgId), isNull(supervisors.deletedAt)];
    if (paging.search.trim()) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(or(like(supervisors.supervisorId, p), like(supervisors.name, p), like(supervisors.email, p), like(supervisors.mobile, p), like(supervisors.designation, p))!);
    }
    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;
    const [rows, countRow] = await Promise.all([
      db.select().from(supervisors).where(whereClause).orderBy(desc(supervisors.updatedAt)).limit(paging.pageSize).offset(offset).all(),
      db.select({ count: sql<number>`count(*)` }).from(supervisors).where(whereClause).get(),
    ]);
    const total = Number(countRow?.count ?? 0);
    return jsonOk({ items: rows.map(mapSupervisor), total, page: paging.page, pageSize: paging.pageSize, pageCount: Math.max(1, Math.ceil(total / paging.pageSize)) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "supervisors_list_error");
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "supervisors:write");
    const body = supervisorInputSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const site = body.assignedSiteId
      ? await db.select({ id: sites.id, name: sites.name }).from(sites).where(and(eq(sites.id, body.assignedSiteId), eq(sites.orgId, session.user.orgId))).get()
      : null;

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    await db.insert(supervisors).values({
      id,
      orgId: session.user.orgId,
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
      revision: 1,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: session.user.id,
      updatedBy: session.user.id,
    });
    await appendAuditLog({ actor: session.user, action: "Supervisor created", module: "Supervisors", recordId: id, description: `${body.supervisorId} — ${body.name} created.`, requestId });
    const created = await db.select().from(supervisors).where(eq(supervisors.id, id)).get();
    return jsonOk({ item: mapSupervisor(created!) }, { status: 201, requestId });
  } catch (error) {
    return jsonError(error, requestId, "supervisors_create_error");
  }
}
