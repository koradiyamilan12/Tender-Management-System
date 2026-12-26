import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { auditLogs, documents, tenders, workOrders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { selectWorkOrdersWithTender } from "@/server/repositories/joined-queries";
import { mapWorkOrder } from "@/server/repositories/mappers";
import { buildPageMeta } from "@/server/repositories/pagination";
import { buildAuditEntry } from "@/server/services/audit";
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
    const orgId = session.user.orgId;
    const db = await getDb();

    const conditions = [eq(workOrders.orgId, orgId), isNull(workOrders.deletedAt)];
    const hasSearch = Boolean(paging.search.trim());
    if (hasSearch) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(
        or(
          like(workOrders.workOrderId, p),
          like(workOrders.workOrderNumber, p),
          like(tenders.name, p),
          like(tenders.siteName, p),
          like(workOrders.contractorName, p),
        )!,
      );
    }
    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;

    const countQuery = hasSearch
      ? db
          .select({ count: sql<number>`count(*)` })
          .from(workOrders)
          .innerJoin(
            tenders,
            and(eq(tenders.orgId, workOrders.orgId), eq(tenders.id, workOrders.tenderId)),
          )
          .where(whereClause)
      : db.select({ count: sql<number>`count(*)` }).from(workOrders).where(whereClause);

    const [rows, countRows] = await db.batch([
      selectWorkOrdersWithTender(db)
        .where(whereClause)
        .orderBy(desc(workOrders.updatedAt), desc(workOrders.id))
        .limit(paging.pageSize)
        .offset(offset),
      countQuery,
    ]);

    const meta = buildPageMeta(countRows[0]?.count, paging.page, paging.pageSize);
    return jsonOk(
      {
        items: rows.map((r) =>
          mapWorkOrder(r.row, {
            tenderName: r.tenderName,
            department: r.department,
            siteName: r.siteName,
          }),
        ),
        ...meta,
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "wo_list_error");
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "workOrders:write");
    const body = workOrderInputSchema.parse(await parseJsonBody(request));
    const orgId = session.user.orgId;
    const db = await getDb();

    const [tenderRows, docRows] = await db.batch([
      db
        .select({
          id: tenders.id,
          name: tenders.name,
          department: tenders.department,
          siteName: tenders.siteName,
        })
        .from(tenders)
        .where(and(eq(tenders.id, body.tenderId), eq(tenders.orgId, orgId), isNull(tenders.deletedAt)))
        .limit(1),
      body.documentId
        ? db
            .select({ id: documents.id })
            .from(documents)
            .where(and(eq(documents.id, body.documentId), eq(documents.orgId, orgId), isNull(documents.deletedAt)))
            .limit(1)
        : db.select({ id: documents.id }).from(documents).where(sql`0`),
    ]);

    const tender = tenderRows[0];
    if (!tender) throw new ApiError(404, "TENDER_NOT_FOUND", "Linked tender does not exist.");
    if (body.documentId && !docRows[0]) {
      throw new ApiError(400, "INVALID_DOCUMENT", "Linked document does not exist or is inactive.");
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const auditEntry = buildAuditEntry({
      actor: session.user,
      action: "Work Order created",
      module: "Work Orders",
      recordId: id,
      description: `${body.workOrderId} created.`,
      requestId,
    });

    const [inserted] = await db.batch([
      db
        .insert(workOrders)
        .values({
          id,
          orgId,
          workOrderId: body.workOrderId,
          workOrderNumber: body.workOrderNumber,
          tenderId: tender.id,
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
        })
        .returning(),
      db.insert(auditLogs).values(auditEntry),
    ]);

    return jsonOk(
      {
        item: mapWorkOrder(inserted[0], {
          tenderName: tender.name,
          department: tender.department,
          siteName: tender.siteName,
        }),
      },
      { status: 201, requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "wo_create_error");
  }
}
