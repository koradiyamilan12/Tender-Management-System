import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { sites } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapSite } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import { paginationQuerySchema, siteInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "sites:read");
    const url = new URL(request.url);
    const paging = paginationQuerySchema.parse({
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 100,
      search: url.searchParams.get("search") ?? "",
    });
    const db = await getDb();
    const conditions = [eq(sites.orgId, session.user.orgId), isNull(sites.deletedAt)];
    if (paging.search.trim()) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(or(like(sites.siteId, p), like(sites.name, p), like(sites.department, p), like(sites.district, p), like(sites.city, p))!);
    }
    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;
    const [rows, countRow] = await Promise.all([
      db.select().from(sites).where(whereClause).orderBy(desc(sites.updatedAt)).limit(paging.pageSize).offset(offset).all(),
      db.select({ count: sql<number>`count(*)` }).from(sites).where(whereClause).get(),
    ]);
    const total = Number(countRow?.count ?? 0);
    return jsonOk({ items: rows.map(mapSite), total, page: paging.page, pageSize: paging.pageSize, pageCount: Math.max(1, Math.ceil(total / paging.pageSize)) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "sites_list_error");
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "sites:write");
    const body = siteInputSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    await db.insert(sites).values({
      id,
      orgId: session.user.orgId,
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
      revision: 1,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: session.user.id,
      updatedBy: session.user.id,
    });
    await appendAuditLog({ actor: session.user, action: "Site created", module: "Sites", recordId: id, description: `${body.siteId} — ${body.name} created.`, requestId });
    const created = await db.select().from(sites).where(eq(sites.id, id)).get();
    return jsonOk({ item: mapSite(created!) }, { status: 201, requestId });
  } catch (error) {
    return jsonError(error, requestId, "sites_create_error");
  }
}
