import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bankGuarantees, tenders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapBankGuarantee } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import { bankGuaranteeSchema, paginationQuerySchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "bankGuarantees:read");
    const url = new URL(request.url);
    const paging = paginationQuerySchema.parse({
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 25,
      search: url.searchParams.get("search") ?? "",
    });
    const status = url.searchParams.get("status")?.trim() || "";
    const db = await getDb();
    const conditions = [eq(bankGuarantees.orgId, session.user.orgId), isNull(bankGuarantees.deletedAt)];
    if (status) conditions.push(eq(bankGuarantees.status, status));
    if (paging.search.trim()) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(
        or(
          like(bankGuarantees.guaranteeId, p),
          like(bankGuarantees.guaranteeNumber, p),
          like(bankGuarantees.tenderName, p),
          like(bankGuarantees.issuingBank, p),
          like(bankGuarantees.applicant, p),
          like(bankGuarantees.beneficiary, p),
        )!,
      );
    }
    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;
    const [rows, countRow] = await Promise.all([
      db.select().from(bankGuarantees).where(whereClause).orderBy(desc(bankGuarantees.updatedAt)).limit(paging.pageSize).offset(offset).all(),
      db.select({ count: sql<number>`count(*)` }).from(bankGuarantees).where(whereClause).get(),
    ]);
    const total = Number(countRow?.count ?? 0);
    return jsonOk(
      {
        items: rows.map(mapBankGuarantee),
        total,
        page: paging.page,
        pageSize: paging.pageSize,
        pageCount: Math.max(1, Math.ceil(total / paging.pageSize)),
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "bg_list_error");
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "bankGuarantees:write");
    const body = bankGuaranteeSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const tender = await db
      .select({ id: tenders.id, name: tenders.name })
      .from(tenders)
      .where(and(eq(tenders.id, body.tenderId), eq(tenders.orgId, session.user.orgId), isNull(tenders.deletedAt)))
      .get();
    if (!tender) throw new ApiError(404, "TENDER_NOT_FOUND", "Linked tender does not exist.");

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    await db.insert(bankGuarantees).values({
      id,
      orgId: session.user.orgId,
      guaranteeId: body.guaranteeId,
      guaranteeNumber: body.guaranteeNumber,
      tenderId: tender.id,
      tenderName: tender.name,
      guaranteeType: body.guaranteeType,
      beneficiary: body.beneficiary,
      applicant: body.applicant,
      issuingBank: body.issuingBank,
      bankBranch: body.bankBranch,
      guaranteeAmountPaise: rupeesToPaise(body.guaranteeAmount),
      currency: "INR",
      issueDate: body.issueDate,
      expiryDate: body.expiryDate,
      claimExpiryDate: body.claimExpiryDate,
      status: body.status,
      confirmationStatus: body.confirmationStatus,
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
      action: "Bank guarantee created",
      module: "Bank Guarantees",
      recordId: id,
      description: `${body.guaranteeNumber} was created.`,
      requestId,
    });
    const created = await db.select().from(bankGuarantees).where(eq(bankGuarantees.id, id)).get();
    return jsonOk({ item: mapBankGuarantee(created!) }, { status: 201, requestId });
  } catch (error) {
    return jsonError(error, requestId, "bg_create_error");
  }
}
