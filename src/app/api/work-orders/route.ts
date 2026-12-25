import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { tenders, workOrders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapWorkOrder } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import { paginationQuerySchema, workOrderInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "workOrders:read");
    const url = new URL(request.url);
    const paging = paginationQuerySchema.parse({
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 25,
      search: url.searchParams.get("search") ?? "",
    });
    const db = await getDb();
    const conditions = [eq(workOrders.orgId, session.user.orgId), isNull(workOrders.deletedAt)];
    if (paging.search.trim()) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(or(like(workOrders.workOrderId, p), like(workOrders.workOrderNumber, p), like(workOrders.tenderName, p), like(workOrders.siteName, p), like(workOrders.contractorName, p))!);
    }
    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;
    const [rows, countRow] = await Promise.all([
      db.select().from(workOrders).where(whereClause).orderBy(desc(workOrders.updatedAt)).limit(paging.pageSize).offset(offset).all(),
      db.select({ count: sql<number>`count(*)` }).from(workOrders).where(whereClause).get(),
    ]);
    const total = Number(countRow?.count ?? 0);
    return jsonOk({ items: rows.map(mapWorkOrder), total, page: paging.page, pageSize: paging.pageSize, pageCount: Math.max(1, Math.ceil(total / paging.pageSize)) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "wo_list_error");
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "workOrders:write");
    const body = workOrderInputSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const tender = await db.select({ id: tenders.id, name: tenders.name, department: tenders.department, siteName: tenders.siteName }).from(tenders).where(and(eq(tenders.id, body.tenderId), eq(tenders.orgId, session.user.orgId), isNull(tenders.deletedAt))).get();
    if (!tender) throw new ApiError(404, "TENDER_NOT_FOUND", "Linked tender does not exist.");

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    await db.insert(workOrders).values({
      id,
      orgId: session.user.orgId,
      workOrderId: body.workOrderId,
      workOrderNumber: body.workOrderNumber,
      tenderId: tender.id,
      tenderName: tender.name,
      department: tender.department,
      siteName: tender.siteName,
      contractorName: body.contractorName,
      orderDate: body.orderDate,
      startDate: body.startDate,
      expectedCompletionDate: body.expectedCompletionDate,
      amountPaise: rupeesToPaise(body.amount),
      description: body.description,
      supervisorName: body.supervisorName,
      status: body.status,
      remarks: body.remarks,
      documentId: body.documentId ?? null,
      revision: 1,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: session.user.id,
      updatedBy: session.user.id,
    });
    await appendAuditLog({ actor: session.user, action: "Work Order created", module: "Work Orders", recordId: id, description: `${body.workOrderId} created.`, requestId });
    const created = await db.select().from(workOrders).where(eq(workOrders.id, id)).get();
    return jsonOk({ item: mapWorkOrder(created!) }, { status: 201, requestId });
  } catch (error) {
    return jsonError(error, requestId, "wo_create_error");
  }
}
