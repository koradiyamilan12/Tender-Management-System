import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { auditLogs, payments, tenders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { selectPaymentsWithTender } from "@/server/repositories/joined-queries";
import { mapPayment } from "@/server/repositories/mappers";
import { buildPageMeta } from "@/server/repositories/pagination";
import { buildAuditEntry } from "@/server/services/audit";
import { paginationQuerySchema, paymentInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "payments:read");
    const url = new URL(request.url);
    const paging = paginationQuerySchema.parse({
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 25,
      search: url.searchParams.get("search") ?? "",
    });
    const orgId = session.user.orgId;
    const db = await getDb();

    const conditions = [eq(payments.orgId, orgId), isNull(payments.deletedAt)];
    const hasSearch = Boolean(paging.search.trim());
    if (hasSearch) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(
        or(
          like(payments.paymentId, p),
          like(tenders.name, p),
          like(payments.transactionNumber, p),
          like(payments.receiptNumber, p),
          like(payments.bankName, p),
        )!,
      );
    }
    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;

    const countQuery = hasSearch
      ? db
          .select({ count: sql<number>`count(*)` })
          .from(payments)
          .innerJoin(
            tenders,
            and(eq(tenders.orgId, payments.orgId), eq(tenders.id, payments.tenderId)),
          )
          .where(whereClause)
      : db.select({ count: sql<number>`count(*)` }).from(payments).where(whereClause);

    const [rows, countRows] = await db.batch([
      selectPaymentsWithTender(db)
        .where(whereClause)
        .orderBy(desc(payments.updatedAt), desc(payments.id))
        .limit(paging.pageSize)
        .offset(offset),
      countQuery,
    ]);

    const meta = buildPageMeta(countRows[0]?.count, paging.page, paging.pageSize);
    return jsonOk(
      { items: rows.map((r) => mapPayment(r.row, { tenderName: r.tenderName })), ...meta },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "payments_list_error");
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "payments:write");
    const body = paymentInputSchema.parse(await parseJsonBody(request));
    const orgId = session.user.orgId;
    const db = await getDb();

    const tender = await db
      .select({ id: tenders.id, name: tenders.name })
      .from(tenders)
      .where(and(eq(tenders.id, body.tenderId), eq(tenders.orgId, orgId), isNull(tenders.deletedAt)))
      .get();
    if (!tender) throw new ApiError(404, "TENDER_NOT_FOUND", "Linked tender does not exist.");
    if (body.paymentStatus === "Verified") {
      throw new ApiError(
        400,
        "INVALID_STATUS",
        "Payments cannot be created as Verified; use the payment verification endpoint.",
      );
    }

    // Payment creation cannot self-verify; only explicit verify action sets Verified.
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const auditEntry = buildAuditEntry({
      actor: session.user,
      action: "Payment created",
      module: "Fee / EMD",
      recordId: id,
      description: `${body.paymentId} recorded for ${tender.name}.`,
      requestId,
    });

    const [inserted] = await db.batch([
      db
        .insert(payments)
        .values({
          id,
          orgId,
          paymentId: body.paymentId,
          tenderId: tender.id,
          feeAmountPaise: rupeesToPaise(body.feeAmount),
          emdAmountPaise: rupeesToPaise(body.emdAmount),
          paymentType: body.paymentType,
          paymentMode: body.paymentMode,
          transactionNumber: body.transactionNumber,
          receiptNumber: body.receiptNumber,
          paymentDate: body.paymentDate,
          bankName: body.bankName,
          paymentStatus: body.paymentStatus,
          verificationStatus: "Pending",
          verifiedBy: null,
          verifiedByUserId: null,
          verificationDate: null,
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
      { item: mapPayment(inserted[0], { tenderName: tender.name }) },
      { status: 201, requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "payments_create_error");
  }
}
