import { and, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { sdAgreements, tenders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapAgreement } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import { agreementInputSchema, paginationQuerySchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "agreements:read");
    const url = new URL(request.url);
    const paging = paginationQuerySchema.parse({
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 25,
      search: url.searchParams.get("search") ?? "",
    });
    const db = await getDb();
    const conditions = [eq(sdAgreements.orgId, session.user.orgId), isNull(sdAgreements.deletedAt)];
    if (paging.search.trim()) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(or(like(sdAgreements.agreementId, p), like(sdAgreements.agreementNumber, p), like(sdAgreements.tenderName, p), like(sdAgreements.contractorName, p))!);
    }
    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;
    const [rows, countRow] = await Promise.all([
      db.select().from(sdAgreements).where(whereClause).orderBy(desc(sdAgreements.updatedAt)).limit(paging.pageSize).offset(offset).all(),
      db.select({ count: sql<number>`count(*)` }).from(sdAgreements).where(whereClause).get(),
    ]);
    const total = Number(countRow?.count ?? 0);
    return jsonOk(
      { items: rows.map(mapAgreement), total, page: paging.page, pageSize: paging.pageSize, pageCount: Math.max(1, Math.ceil(total / paging.pageSize)) },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "agreements_list_error");
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "agreements:write");
    const body = agreementInputSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const tender = await db.select({ id: tenders.id, name: tenders.name, department: tenders.department }).from(tenders).where(and(eq(tenders.id, body.tenderId), eq(tenders.orgId, session.user.orgId), isNull(tenders.deletedAt))).get();
    if (!tender) throw new ApiError(404, "TENDER_NOT_FOUND", "Linked tender does not exist.");

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    await db.insert(sdAgreements).values({
      id,
      orgId: session.user.orgId,
      agreementId: body.agreementId,
      tenderId: tender.id,
      tenderName: tender.name,
      agreementNumber: body.agreementNumber,
      agreementDate: body.agreementDate,
      securityDepositPaise: rupeesToPaise(body.securityDeposit),
      startDate: body.startDate,
      endDate: body.endDate,
      contractorName: body.contractorName,
      department: tender.department,
      approvalStatus: body.approvalStatus,
      remarks: body.remarks,
      documentId: body.documentId ?? null,
      revision: 1,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: session.user.id,
      updatedBy: session.user.id,
    });
    await appendAuditLog({ actor: session.user, action: "SD Agreement created", module: "SD Agreements", recordId: id, description: `${body.agreementId} created.`, requestId });
    const created = await db.select().from(sdAgreements).where(eq(sdAgreements.id, id)).get();
    return jsonOk({ item: mapAgreement(created!) }, { status: 201, requestId });
  } catch (error) {
    return jsonError(error, requestId, "agreements_create_error");
  }
}
