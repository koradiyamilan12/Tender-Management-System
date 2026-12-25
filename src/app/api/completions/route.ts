import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { tenders, workCompletions } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapWorkCompletion } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import { paginationQuerySchema, workCompletionInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "completions:read");
    const url = new URL(request.url);
    const paging = paginationQuerySchema.parse({
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 25,
      search: url.searchParams.get("search") ?? "",
    });
    const db = await getDb();
    const conditions = [eq(workCompletions.orgId, session.user.orgId), isNull(workCompletions.deletedAt)];
    if (paging.search.trim()) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(or(like(workCompletions.completionId, p), like(workCompletions.certificateNumber, p), like(workCompletions.siteName, p), like(workCompletions.workOrderId, p))!);
    }
    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;
    const [rows, countRow] = await Promise.all([
      db.select().from(workCompletions).where(whereClause).orderBy(desc(workCompletions.updatedAt)).limit(paging.pageSize).offset(offset).all(),
      db.select({ count: sql<number>`count(*)` }).from(workCompletions).where(whereClause).get(),
    ]);
    const total = Number(countRow?.count ?? 0);
    return jsonOk({ items: rows.map(mapWorkCompletion), total, page: paging.page, pageSize: paging.pageSize, pageCount: Math.max(1, Math.ceil(total / paging.pageSize)) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "wc_list_error");
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "completions:write");
    const body = workCompletionInputSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const tender = await db.select({ id: tenders.id, siteName: tenders.siteName, supervisorName: tenders.supervisorName }).from(tenders).where(and(eq(tenders.id, body.tenderId), eq(tenders.orgId, session.user.orgId), isNull(tenders.deletedAt))).get();
    if (!tender) throw new ApiError(404, "TENDER_NOT_FOUND", "Linked tender does not exist.");

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    await db.insert(workCompletions).values({
      id,
      orgId: session.user.orgId,
      completionId: body.completionId,
      tenderId: tender.id,
      workOrderId: body.workOrderId,
      siteName: tender.siteName,
      supervisorName: tender.supervisorName,
      workStartDate: body.workStartDate,
      actualCompletionDate: body.actualCompletionDate,
      approvedAmountPaise: rupeesToPaise(body.approvedAmount),
      description: body.description,
      inspectionDate: body.inspectionDate,
      inspectionStatus: body.inspectionStatus,
      certificateNumber: body.certificateNumber,
      certificateDate: body.certificateDate,
      status: body.status,
      remarks: body.remarks,
      revision: 1,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: session.user.id,
      updatedBy: session.user.id,
    });
    await appendAuditLog({ actor: session.user, action: "Work Completion created", module: "Work Completion", recordId: id, description: `${body.completionId} created.`, requestId });
    const created = await db.select().from(workCompletions).where(eq(workCompletions.id, id)).get();
    return jsonOk({ item: mapWorkCompletion(created!) }, { status: 201, requestId });
  } catch (error) {
    return jsonError(error, requestId, "wc_create_error");
  }
}
