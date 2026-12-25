import { and, asc, desc, eq, gte, isNull, like, lte, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { sites, supervisors, tenders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { isSupervisorScoped } from "@/server/auth/permissions";
import {
  ApiError,
  createRequestId,
  jsonError,
  jsonOk,
  parseJsonBody,
} from "@/server/http";
import { mapTender } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import { paginationQuerySchema, tenderInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "tenders:read");
    const url = new URL(request.url);
    const paging = paginationQuerySchema.parse({
      page: url.searchParams.get("page") ?? 1,
      pageSize: url.searchParams.get("pageSize") ?? 25,
      search: url.searchParams.get("search") ?? "",
      sortBy: url.searchParams.get("sortBy") ?? "updatedAt",
      sortDir: url.searchParams.get("sortDir") ?? "desc",
    });

    const status = url.searchParams.get("status")?.trim() || "";
    const department = url.searchParams.get("department")?.trim() || "";
    const stage = url.searchParams.get("stage")?.trim() || "";
    const from = url.searchParams.get("from")?.trim() || "";
    const to = url.searchParams.get("to")?.trim() || "";

    const db = await getDb();
    const conditions = [eq(tenders.orgId, session.user.orgId), isNull(tenders.deletedAt)];

    // Supervisor scoping: only tenders assigned to this supervisor
    if (isSupervisorScoped(session.user.role, session.user.supervisorId)) {
      conditions.push(eq(tenders.supervisorId, session.user.supervisorId!));
    }
    if (status) conditions.push(eq(tenders.status, status));
    if (department) conditions.push(eq(tenders.department, department));
    if (stage) conditions.push(eq(tenders.workflowStage, stage));
    if (from) conditions.push(gte(tenders.applicationDate, from));
    if (to) conditions.push(lte(tenders.applicationDate, to));
    if (paging.search.trim()) {
      const pattern = `%${paging.search.trim()}%`;
      conditions.push(
        or(
          like(tenders.tenderId, pattern),
          like(tenders.tenderNumber, pattern),
          like(tenders.name, pattern),
          like(tenders.department, pattern),
          like(tenders.siteName, pattern),
          like(tenders.supervisorName, pattern),
        )!,
      );
    }

    const whereClause = and(...conditions);

    const sortColumn = (() => {
      switch (paging.sortBy) {
        case "tenderId":
          return tenders.tenderId;
        case "name":
          return tenders.name;
        case "department":
          return tenders.department;
        case "amount":
          return tenders.amountPaise;
        case "submissionDeadline":
          return tenders.submissionDeadline;
        case "workflowStage":
          return tenders.workflowStage;
        case "status":
          return tenders.status;
        case "siteName":
          return tenders.siteName;
        case "supervisorName":
          return tenders.supervisorName;
        case "applicationDate":
          return tenders.applicationDate;
        default:
          return tenders.updatedAt;
      }
    })();

    const orderExpr = paging.sortDir === "asc" ? asc(sortColumn) : desc(sortColumn);
    const offset = (paging.page - 1) * paging.pageSize;

    const [rows, countRows, deptRows] = await db.batch([
      db
        .select()
        .from(tenders)
        .where(whereClause)
        .orderBy(orderExpr, asc(tenders.id))
        .limit(paging.pageSize)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)` })
        .from(tenders)
        .where(whereClause),
      db
        .selectDistinct({ department: tenders.department })
        .from(tenders)
        .where(and(eq(tenders.orgId, session.user.orgId), isNull(tenders.deletedAt)))
        .orderBy(asc(tenders.department)),
    ]);
    const countRow = countRows[0];

    const total = Number(countRow?.count ?? 0);
    const pageCount = Math.max(1, Math.ceil(total / paging.pageSize));

    return jsonOk(
      {
        items: rows.map(mapTender),
        total,
        page: Math.min(paging.page, pageCount),
        pageSize: paging.pageSize,
        pageCount,
        departments: deptRows.map((d) => d.department).filter(Boolean),
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "tenders_list_error");
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "tenders:write");
    const body = tenderInputSchema.parse(await parseJsonBody(request));
    const db = await getDb();

    const duplicate = await db
      .select({ id: tenders.id })
      .from(tenders)
      .where(
        and(
          eq(tenders.orgId, session.user.orgId),
          eq(tenders.tenderId, body.tenderId),
        ),
      )
      .get();
    if (duplicate) {
      throw new ApiError(409, "DUPLICATE_TENDER_ID", "A tender with this Tender ID already exists.");
    }

    let siteRow = null;
    if (body.siteId) {
      siteRow = await db
        .select()
        .from(sites)
        .where(and(eq(sites.id, body.siteId), eq(sites.orgId, session.user.orgId)))
        .get();
    } else {
      siteRow = await db
        .select()
        .from(sites)
        .where(and(eq(sites.name, body.siteName), eq(sites.orgId, session.user.orgId)))
        .get();
    }

    let supervisorRow = null;
    if (body.supervisorId) {
      supervisorRow = await db
        .select()
        .from(supervisors)
        .where(
          and(
            eq(supervisors.id, body.supervisorId),
            eq(supervisors.orgId, session.user.orgId),
          ),
        )
        .get();
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const submit = Boolean(body.submit);

    const record: typeof tenders.$inferInsert = {
      id,
      orgId: session.user.orgId,
      tenderId: body.tenderId,
      tenderNumber: body.tenderNumber || body.tenderId,
      name: body.name,
      referenceNumber: body.referenceNumber,
      department: body.department,
      organization: body.organization || "Gujarat Public Works Authority",
      category: body.category,
      tenderType: body.tenderType,
      description: body.description,
      applicationDate: body.applicationDate,
      submissionDeadline: body.submissionDeadline,
      openingDate: body.openingDate,
      amountPaise: rupeesToPaise(body.amount),
      emdAmountPaise: rupeesToPaise(body.emdAmount),
      feeAmountPaise: rupeesToPaise(body.feeAmount),
      securityDepositPaise:
        body.securityDeposit !== undefined
          ? rupeesToPaise(body.securityDeposit)
          : Math.round(rupeesToPaise(body.amount) * 0.05),
      validityDays: body.validityDays,
      paymentMode: body.paymentMode,
      financialRemarks: body.financialRemarks,
      siteId: siteRow?.id ?? null,
      siteName: siteRow?.name ?? body.siteName,
      siteAddress: siteRow?.address ?? body.siteAddress,
      district: body.district,
      taluka: body.taluka,
      city: siteRow?.city ?? body.city,
      state: siteRow?.state ?? body.state,
      pinCode: siteRow?.pinCode ?? body.pinCode,
      supervisorId: supervisorRow?.id ?? null,
      supervisorName: supervisorRow?.name ?? body.supervisorName,
      siteContact: supervisorRow?.mobile ?? body.siteContact,
      assignedEmployee: body.assignedEmployee,
      notes: body.notes,
      internalRemarks: body.internalRemarks,
      status: submit ? "Submitted" : "Draft",
      workflowStage: submit ? "Fee / EMD Verification" : "Draft",
      revision: 1,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: session.user.id,
      updatedBy: session.user.id,
    };

    const created = await db.insert(tenders).values(record).returning().get();

    await appendAuditLog({
      actor: session.user,
      action: submit ? "Tender submitted" : "Tender draft created",
      module: "Tender Management",
      recordId: id,
      description: `${body.tenderId} was ${submit ? "submitted" : "saved as a draft"}.`,
      requestId,
    });

    return jsonOk({ item: mapTender(created) }, { status: 201, requestId });
  } catch (error) {
    return jsonError(error, requestId, "tenders_create_error");
  }
}
