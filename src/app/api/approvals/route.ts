import { and, desc, eq, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { approvals, tenders } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk } from "@/server/http";
import { mapApproval } from "@/server/repositories/mappers";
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
    const db = await getDb();
    const conditions = [eq(approvals.orgId, session.user.orgId)];

    if (paging.search.trim()) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(
        or(
          like(approvals.stage, p),
          like(approvals.changedBy, p),
          like(approvals.remarks, p),
          like(tenders.tenderId, p),
        )!,
      );
    }

    const offset = (paging.page - 1) * paging.pageSize;
    const hasSearch = Boolean(paging.search.trim());
    const countQuery = hasSearch
      ? db
          .select({ count: sql<number>`count(*)` })
          .from(approvals)
          .leftJoin(tenders, eq(approvals.tenderId, tenders.id))
          .where(and(...conditions))
      : db
          .select({ count: sql<number>`count(*)` })
          .from(approvals)
          .where(and(...conditions));

    const [rows, countRows] = await db.batch([
      db
        .select({
          approval: approvals,
          tenderCode: tenders.tenderId,
          tenderName: tenders.name,
        })
        .from(approvals)
        .leftJoin(tenders, eq(approvals.tenderId, tenders.id))
        .where(and(...conditions))
        .orderBy(desc(approvals.createdAt))
        .limit(paging.pageSize)
        .offset(offset),
      countQuery,
    ]);
    const countRow = countRows[0];

    const total = Number(countRow?.count ?? 0);
    const pageCount = Math.max(1, Math.ceil(total / paging.pageSize));

    return jsonOk(
      {
        items: rows.map((r) => ({
          ...mapApproval(r.approval),
          tenderCode: r.tenderCode ?? null,
          tenderName: r.tenderName ?? null,
        })),
        total,
        page: Math.min(paging.page, pageCount),
        pageSize: paging.pageSize,
        pageCount,
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "approvals_list_error");
  }
}
