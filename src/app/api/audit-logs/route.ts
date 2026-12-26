import { and, desc, eq, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { auditLogs } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk } from "@/server/http";
import { mapAuditLog } from "@/server/repositories/mappers";
import { paginationQuerySchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "auditLogs:read");
    const url = new URL(request.url);
    const paging = paginationQuerySchema.parse({
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 30,
      search: url.searchParams.get("search") ?? "",
    });
    const db = await getDb();
    const conditions = [eq(auditLogs.orgId, session.user.orgId)];

    if (paging.search.trim()) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(
        or(
          like(auditLogs.action, p),
          like(auditLogs.module, p),
          like(auditLogs.description, p),
          like(auditLogs.user, p),
          like(auditLogs.recordId, p),
        )!,
      );
    }

    const offset = (paging.page - 1) * paging.pageSize;
    const whereClause = and(...conditions);
    const [rows, countRows] = await db.batch([
      db
        .select()
        .from(auditLogs)
        .where(whereClause)
        .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
        .limit(paging.pageSize)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)` })
        .from(auditLogs)
        .where(whereClause),
    ]);
    const countRow = countRows[0];

    const total = Number(countRow?.count ?? 0);
    const pageCount = Math.max(1, Math.ceil(total / paging.pageSize));
    const safePage = Math.min(paging.page, pageCount);

    return jsonOk(
      {
        items: rows.map(mapAuditLog),
        total,
        page: safePage,
        pageSize: paging.pageSize,
        pageCount,
        hasNextPage: safePage < pageCount,
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "audit_logs_list_error");
  }
}
