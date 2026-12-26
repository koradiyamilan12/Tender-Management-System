import { and, desc, eq, getTableColumns, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { approvals, tenders } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk } from "@/server/http";
import { mapApproval } from "@/server/repositories/mappers";
import { buildPageMeta } from "@/server/repositories/pagination";
import { paginationQuerySchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "approvals:read");
    const url = new URL(request.url);
    const paging = paginationQuerySchema.parse({
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 25,
      search: url.searchParams.get("search") ?? "",
    });
    const orgId = session.user.orgId;
    const db = await getDb();
    const conditions = [eq(approvals.orgId, orgId)];

    const hasSearch = Boolean(paging.search.trim());
    if (hasSearch) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(
        or(
          like(approvals.stage, p),
          like(approvals.changedBy, p),
          like(approvals.remarks, p),
          like(tenders.tenderId, p),
          like(tenders.name, p),
        )!,
      );
    }

    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;

    // Single JOIN query eliminates the separate tenders IN(...) follow-up round-trip.
    const [rows, countRows] = await db.batch([
      db
        .select({
          ...getTableColumns(approvals),
          tenderCode: sql<string>`${tenders.tenderId}`.as("tender_code"),
          tenderName: sql<string>`${tenders.name}`.as("tender_name"),
          tenderDbId: sql<string>`${tenders.id}`.as("tender_db_id"),
        })
        .from(approvals)
        .innerJoin(
          tenders,
          and(eq(tenders.orgId, approvals.orgId), eq(tenders.id, approvals.tenderId)),
        )
        .where(whereClause)
        .orderBy(desc(approvals.createdAt), desc(approvals.id))
        .limit(paging.pageSize)
        .offset(offset),
      hasSearch
        ? db
            .select({ count: sql<number>`count(*)` })
            .from(approvals)
            .innerJoin(
              tenders,
              and(eq(tenders.orgId, approvals.orgId), eq(tenders.id, approvals.tenderId)),
            )
            .where(whereClause)
        : db.select({ count: sql<number>`count(*)` }).from(approvals).where(whereClause),
    ]);

    const meta = buildPageMeta(countRows[0]?.count, paging.page, paging.pageSize);

    return jsonOk(
      {
        items: rows.map((r) => ({
          ...mapApproval(r),
          tenderCode: r.tenderCode,
          tenderName: r.tenderName,
          tenderDbId: r.tenderDbId,
        })),
        ...meta,
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "approvals_list_error");
  }
}
