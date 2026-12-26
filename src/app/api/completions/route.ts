import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { auditLogs, tenders, workCompletions, workOrders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { selectWorkCompletionsWithTender } from "@/server/repositories/joined-queries";
import { mapWorkCompletion } from "@/server/repositories/mappers";
import { buildPageMeta } from "@/server/repositories/pagination";
import { buildAuditEntry } from "@/server/services/audit";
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
    const orgId = session.user.orgId;
    const db = await getDb();

    const conditions = [eq(workCompletions.orgId, orgId), isNull(workCompletions.deletedAt)];
    const hasSearch = Boolean(paging.search.trim());
    if (hasSearch) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(
        or(
          like(workCompletions.completionId, p),
          like(workCompletions.certificateNumber, p),
          like(tenders.siteName, p),
          like(workCompletions.workOrderId, p),
        )!,
      );
    }
    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;

    const countQuery = hasSearch
      ? db
          .select({ count: sql<number>`count(*)` })
          .from(workCompletions)
          .innerJoin(
            tenders,
            and(eq(tenders.orgId, workCompletions.orgId), eq(tenders.id, workCompletions.tenderId)),
          )
          .where(whereClause)
      : db.select({ count: sql<number>`count(*)` }).from(workCompletions).where(whereClause);

    const [rows, countRows] = await db.batch([
      selectWorkCompletionsWithTender(db)
        .where(whereClause)
        .orderBy(desc(workCompletions.updatedAt), desc(workCompletions.id))
        .limit(paging.pageSize)
        .offset(offset),
      countQuery,
    ]);

    const meta = buildPageMeta(countRows[0]?.count, paging.page, paging.pageSize);
    return jsonOk(
      {
        items: rows.map((r) =>
          mapWorkCompletion(r.row, { siteName: r.siteName, supervisorName: r.supervisorName }),
        ),
        ...meta,
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "wc_list_error");
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "completions:write");
    const body = workCompletionInputSchema.parse(await parseJsonBody(request));
    const orgId = session.user.orgId;
    const db = await getDb();

    const [tenderRows, woRows] = await db.batch([
      db
        .select({
          id: tenders.id,
          siteName: tenders.siteName,
          supervisorName: tenders.supervisorName,
        })
        .from(tenders)
        .where(and(eq(tenders.id, body.tenderId), eq(tenders.orgId, orgId), isNull(tenders.deletedAt)))
        .limit(1),
      db
        .select({ id: workOrders.id, tenderId: workOrders.tenderId })
        .from(workOrders)
        .where(
          and(
            eq(workOrders.id, body.workOrderId),
            eq(workOrders.orgId, orgId),
            isNull(workOrders.deletedAt),
          ),
        )
        .limit(1),
    ]);

    const tender = tenderRows[0];
    if (!tender) throw new ApiError(404, "TENDER_NOT_FOUND", "Linked tender does not exist.");
    const wo = woRows[0];
    if (!wo) throw new ApiError(404, "WORK_ORDER_NOT_FOUND", "Linked work order does not exist.");
    if (wo.tenderId !== tender.id) {
      throw new ApiError(
        400,
        "WORK_ORDER_TENDER_MISMATCH",
        "The selected work order does not belong to this tender.",
      );
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const auditEntry = buildAuditEntry({
      actor: session.user,
      action: "Work Completion created",
      module: "Work Completion",
      recordId: id,
      description: `${body.completionId} created.`,
      requestId,
    });

    const [inserted] = await db.batch([
      db
        .insert(workCompletions)
        .values({
          id,
          orgId,
          completionId: body.completionId,
          tenderId: tender.id,
          workOrderId: wo.id,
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
        })
        .returning(),
      db.insert(auditLogs).values(auditEntry),
    ]);

    return jsonOk(
      {
        item: mapWorkCompletion(inserted[0], {
          siteName: tender.siteName,
          supervisorName: tender.supervisorName,
        }),
      },
      { status: 201, requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "wc_create_error");
  }
}
