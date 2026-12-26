import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { auditLogs, sites } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapSite } from "@/server/repositories/mappers";
import { buildPageMeta } from "@/server/repositories/pagination";
import { buildAuditEntry } from "@/server/services/audit";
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
      conditions.push(
        or(
          like(sites.siteId, p),
          like(sites.name, p),
          like(sites.department, p),
          like(sites.district, p),
          like(sites.city, p),
        )!,
      );
    }
    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;

    const [rows, countRows] = await db.batch([
      db
        .select()
        .from(sites)
        .where(whereClause)
        .orderBy(desc(sites.updatedAt), desc(sites.id))
        .limit(paging.pageSize)
        .offset(offset),
      db.select({ count: sql<number>`count(*)` }).from(sites).where(whereClause),
    ]);

    const meta = buildPageMeta(countRows[0]?.count, paging.page, paging.pageSize);
    return jsonOk({ items: rows.map(mapSite), ...meta }, { requestId });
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
    const auditEntry = buildAuditEntry({
      actor: session.user,
      action: "Site created",
      module: "Sites",
      recordId: id,
      description: `${body.siteId} — ${body.name} created.`,
      requestId,
    });

    const [inserted] = await db.batch([
      db
        .insert(sites)
        .values({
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
        })
        .returning(),
      db.insert(auditLogs).values(auditEntry),
    ]);

    return jsonOk({ item: mapSite(inserted[0]) }, { status: 201, requestId });
  } catch (error) {
    return jsonError(error, requestId, "sites_create_error");
  }
}
