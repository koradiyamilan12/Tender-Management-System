import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { payments, tenders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapPayment } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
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
    const db = await getDb();
    const conditions = [eq(payments.orgId, session.user.orgId), isNull(payments.deletedAt)];
    if (paging.search.trim()) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(
        or(
          like(payments.paymentId, p),
          like(payments.tenderName, p),
          like(payments.transactionNumber, p),
          like(payments.receiptNumber, p),
          like(payments.bankName, p),
        )!,
      );
    }
    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;
    const [rows, countRow] = await Promise.all([
      db.select().from(payments).where(whereClause).orderBy(desc(payments.updatedAt)).limit(paging.pageSize).offset(offset).all(),
      db.select({ count: sql<number>`count(*)` }).from(payments).where(whereClause).get(),
    ]);
    const total = Number(countRow?.count ?? 0);
    return jsonOk(
      { items: rows.map(mapPayment), total, page: paging.page, pageSize: paging.pageSize, pageCount: Math.max(1, Math.ceil(total / paging.pageSize)) },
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
    const db = await getDb();
    const tender = await db
      .select({ id: tenders.id, name: tenders.name })
      .from(tenders)
      .where(and(eq(tenders.id, body.tenderId), eq(tenders.orgId, session.user.orgId), isNull(tenders.deletedAt)))
      .get();
    if (!tender) throw new ApiError(404, "TENDER_NOT_FOUND", "Linked tender does not exist.");

    // Payment creation cannot self-verify; only explicit verify action sets Verified.
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    await db.insert(payments).values({
      id,
      orgId: session.user.orgId,
      paymentId: body.paymentId,
      tenderId: tender.id,
      tenderName: tender.name,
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
    });
    await appendAuditLog({
      actor: session.user,
      action: "Payment created",
      module: "Fee / EMD",
      recordId: id,
      description: `${body.paymentId} recorded for ${tender.name}.`,
      requestId,
    });
    const created = await db.select().from(payments).where(eq(payments.id, id)).get();
    return jsonOk({ item: mapPayment(created!) }, { status: 201, requestId });
  } catch (error) {
    return jsonError(error, requestId, "payments_create_error");
  }
}
