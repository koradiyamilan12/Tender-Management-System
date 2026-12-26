import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { documents } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk } from "@/server/http";
import { mapDocument } from "@/server/repositories/mappers";
import { paginationQuerySchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "documents:read");
    const url = new URL(request.url);
    const paging = paginationQuerySchema.parse({
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 25,
      search: url.searchParams.get("search") ?? "",
    });
    const category = url.searchParams.get("category")?.trim() || "";
    const status = url.searchParams.get("uploadStatus")?.trim() || "";
    const tenderId = url.searchParams.get("tenderId")?.trim() || "";
    const checkSha = url.searchParams.get("sha256")?.trim() || "";

    const db = await getDb();

    if (checkSha) {
      const existing = await db
        .select({ id: documents.id, title: documents.title, fileName: documents.fileName, documentId: documents.documentId })
        .from(documents)
        .where(
          and(
            eq(documents.orgId, session.user.orgId),
            eq(documents.sha256, checkSha),
            isNull(documents.deletedAt),
          ),
        )
        .get();
      return jsonOk({ duplicate: existing ?? null }, { requestId });
    }

    const conditions = [eq(documents.orgId, session.user.orgId), isNull(documents.deletedAt)];
    if (category) conditions.push(eq(documents.category, category));
    if (status) conditions.push(eq(documents.uploadStatus, status as "pending" | "uploading" | "ready" | "failed" | "missing"));
    if (tenderId) conditions.push(eq(documents.tenderId, tenderId));
    if (paging.search.trim()) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(
        or(
          like(documents.documentId, p),
          like(documents.title, p),
          like(documents.fileName, p),
          like(documents.originalFileName, p),
        )!,
      );
    }

    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;

    const [rows, countRows, totalBytesRows] = await db.batch([
      db.select().from(documents).where(whereClause).orderBy(desc(documents.createdAt), desc(documents.id)).limit(paging.pageSize).offset(offset),
      db.select({ count: sql<number>`count(*)` }).from(documents).where(whereClause),
      db.select({ totalBytes: sql<number>`coalesce(sum(size_bytes), 0)` }).from(documents).where(and(eq(documents.orgId, session.user.orgId), isNull(documents.deletedAt))),
    ]);
    const total = Number(countRows[0]?.count ?? 0);
    const totalBytesRow = totalBytesRows[0];
    const pageCount = Math.max(1, Math.ceil(total / paging.pageSize));

    return jsonOk(
      {
        items: rows.map(mapDocument),
        total,
        totalBytes: Number(totalBytesRow?.totalBytes ?? 0),
        page: paging.page,
        pageSize: paging.pageSize,
        pageCount,
        hasNextPage: paging.page < pageCount,
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "documents_list_error");
  }
}
