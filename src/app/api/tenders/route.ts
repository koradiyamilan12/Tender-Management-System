import { and, asc, desc, eq, gte, isNull, like, lte, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { auditLogs, sites, supervisors, tenders } from "@/db/schema";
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
import { buildPageMeta } from "@/server/repositories/pagination";
import { buildAuditEntry } from "@/server/services/audit";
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
    const idTieBreak = paging.sortDir === "asc" ? asc(tenders.id) : desc(tenders.id);
    const offset = (paging.page - 1) * paging.pageSize;

    const [rows, countRows, deptRows] = await db.batch([
      db
        .select()
        .from(tenders)
        .where(whereClause)
        .orderBy(orderExpr, idTieBreak)
        .limit(paging.pageSize)
        .offset(offset),
      db.select({ count: sql<number>`count(*)` }).from(tenders).where(whereClause),
      db
        .selectDistinct({ department: tenders.department })
        .from(tenders)
        .where(and(eq(tenders.orgId, session.user.orgId), isNull(tenders.deletedAt)))
        .orderBy(asc(tenders.department)),
    ]);

    const meta = buildPageMeta(countRows[0]?.count, paging.page, paging.pageSize);

    return jsonOk(
      {
        items: rows.map(mapTender),
        ...meta,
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
    const orgId = session.user.orgId;

    // Fetch site and supervisor references in 1 D1 batch round-trip (only active records allowed)
    const [siteRows, supervisorRows] = await db.batch([
      body.siteId
        ? db
            .select({
              id: sites.id,
              name: sites.name,
              address: sites.address,
              city: sites.city,
              state: sites.state,
              pinCode: sites.pinCode,
            })
            .from(sites)
            .where(and(eq(sites.id, body.siteId), eq(sites.orgId, orgId), isNull(sites.deletedAt)))
        : db
            .select({
              id: sites.id,
              name: sites.name,
              address: sites.address,
              city: sites.city,
              state: sites.state,
              pinCode: sites.pinCode,
            })
            .from(sites)
            .where(and(eq(sites.name, body.siteName), eq(sites.orgId, orgId), isNull(sites.deletedAt)))
            .limit(1),
      body.supervisorId
        ? db
            .select({
              id: supervisors.id,
              name: supervisors.name,
              mobile: supervisors.mobile,
            })
            .from(supervisors)
            .where(
              and(
                eq(supervisors.id, body.supervisorId),
                eq(supervisors.orgId, orgId),
                isNull(supervisors.deletedAt),
              ),
            )
        : db
            .select({
              id: supervisors.id,
              name: supervisors.name,
              mobile: supervisors.mobile,
            })
            .from(supervisors)
            .where(sql`0`),
    ]);

    if (body.siteId && !siteRows[0]) {
      throw new ApiError(400, "INVALID_SITE", "Selected site does not exist or is inactive.");
    }
    if (body.supervisorId && !supervisorRows[0]) {
      throw new ApiError(
        400,
        "INVALID_SUPERVISOR",
        "Selected supervisor does not exist or is inactive.",
      );
    }

    const siteRow = siteRows[0] ?? null;
    const supervisorRow = supervisorRows[0] ?? null;

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const submit = Boolean(body.submit);

    const record: typeof tenders.$inferInsert = {
      id,
      orgId,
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

    const auditEntry = buildAuditEntry({
      actor: session.user,
      action: submit ? "Tender submitted" : "Tender draft created",
      module: "Tender Management",
      recordId: id,
      description: `${body.tenderId} was ${submit ? "submitted" : "saved as a draft"}.`,
      requestId,
    });

    // Atomic batch: tender insert (RETURNING) + audit log commit together in 1 round-trip
    const [insertedRows] = await db.batch([
      db.insert(tenders).values(record).returning(),
      db.insert(auditLogs).values(auditEntry),
    ]);

    return jsonOk({ item: mapTender(insertedRows[0]) }, { status: 201, requestId });
  } catch (error) {
    return jsonError(error, requestId, "tenders_create_error");
  }
}
