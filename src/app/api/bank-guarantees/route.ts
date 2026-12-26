import { and, asc, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { auditLogs, bankGuarantees, tenders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { selectBankGuaranteesWithTender } from "@/server/repositories/joined-queries";
import { mapBankGuarantee } from "@/server/repositories/mappers";
import { buildPageMeta } from "@/server/repositories/pagination";
import { buildAuditEntry } from "@/server/services/audit";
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
    const orgId = session.user.orgId;
    const db = await getDb();

    const conditions = [eq(bankGuarantees.orgId, orgId), isNull(bankGuarantees.deletedAt)];
    if (status) conditions.push(eq(bankGuarantees.status, status));
    const hasSearch = Boolean(paging.search.trim());
    if (hasSearch) {
      const p = `%${paging.search.trim()}%`;
      conditions.push(
        or(
          like(bankGuarantees.guaranteeId, p),
          like(bankGuarantees.guaranteeNumber, p),
          like(tenders.name, p),
          like(bankGuarantees.issuingBank, p),
          like(bankGuarantees.applicant, p),
          like(bankGuarantees.beneficiary, p),
        )!,
      );
    }
    const whereClause = and(...conditions);
    const offset = (paging.page - 1) * paging.pageSize;

    const countQuery = hasSearch
      ? db
          .select({ count: sql<number>`count(*)` })
          .from(bankGuarantees)
          .innerJoin(
            tenders,
            and(eq(tenders.orgId, bankGuarantees.orgId), eq(tenders.id, bankGuarantees.tenderId)),
          )
          .where(whereClause)
      : db.select({ count: sql<number>`count(*)` }).from(bankGuarantees).where(whereClause);

    const [rows, countRows] = await db.batch([
      selectBankGuaranteesWithTender(db)
        .where(whereClause)
        .orderBy(desc(bankGuarantees.updatedAt), desc(bankGuarantees.id))
        .limit(paging.pageSize)
        .offset(offset),
      countQuery,
    ]);

    const meta = buildPageMeta(countRows[0]?.count, paging.page, paging.pageSize);
    return jsonOk(
      {
        items: rows.map((r) => mapBankGuarantee(r.row, { tenderName: r.tenderName })),
        ...meta,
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
    const orgId = session.user.orgId;
    const db = await getDb();

    const tender = await db
      .select({ id: tenders.id, name: tenders.name })
      .from(tenders)
      .where(and(eq(tenders.id, body.tenderId), eq(tenders.orgId, orgId), isNull(tenders.deletedAt)))
      .get();
    if (!tender) throw new ApiError(404, "TENDER_NOT_FOUND", "Linked tender does not exist.");

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const auditEntry = buildAuditEntry({
      actor: session.user,
      action: "Bank guarantee created",
      module: "Bank Guarantees",
      recordId: id,
      description: `${body.guaranteeNumber} was created.`,
      requestId,
    });

    const [inserted] = await db.batch([
      db
        .insert(bankGuarantees)
        .values({
          id,
          orgId,
          guaranteeId: body.guaranteeId,
          guaranteeNumber: body.guaranteeNumber,
          tenderId: tender.id,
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
        })
        .returning(),
      db.insert(auditLogs).values(auditEntry),
    ]);

    void asc;
    return jsonOk(
      { item: mapBankGuarantee(inserted[0], { tenderName: tender.name }) },
      { status: 201, requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "bg_create_error");
  }
}
