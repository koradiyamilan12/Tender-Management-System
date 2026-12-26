import { and, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { tenders } from "@/db/schema";
import { paiseToRupees } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk } from "@/server/http";

export const dynamic = "force-dynamic";

const MAX_REPORT_ROWS = 500;

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "reports:read");
    const url = new URL(request.url);
    const department = url.searchParams.get("department")?.trim() || "";
    const status = url.searchParams.get("status")?.trim() || "";
    const from = url.searchParams.get("from")?.trim() || "";
    const to = url.searchParams.get("to")?.trim() || "";

    const db = await getDb();
    const orgId = session.user.orgId;
    const conditions = [eq(tenders.orgId, orgId), isNull(tenders.deletedAt)];
    if (department) conditions.push(eq(tenders.department, department));
    if (status) conditions.push(eq(tenders.status, status));
    if (from) conditions.push(gte(tenders.applicationDate, from));
    if (to) conditions.push(lte(tenders.applicationDate, to));
    const whereClause = and(...conditions);

    const [rows, summaryRows, byDeptRows, allDepts] = await db.batch([
      db
        .select({
          id: tenders.id,
          tenderId: tenders.tenderId,
          name: tenders.name,
          department: tenders.department,
          siteName: tenders.siteName,
          amountPaise: tenders.amountPaise,
          status: tenders.status,
          applicationDate: tenders.applicationDate,
        })
        .from(tenders)
        .where(whereClause)
        .orderBy(desc(tenders.applicationDate), desc(tenders.id))
        .limit(MAX_REPORT_ROWS),
      db
        .select({
          matched: sql<number>`count(*)`,
          totalPaise: sql<number>`coalesce(sum(${tenders.amountPaise}), 0)`,
          approved: sql<number>`coalesce(sum(case when ${tenders.status} = 'Approved' then 1 else 0 end), 0)`,
          pending: sql<number>`coalesce(sum(case when ${tenders.status} in ('Pending','Under Review','Submitted') then 1 else 0 end), 0)`,
        })
        .from(tenders)
        .where(whereClause),
      db
        .select({
          department: tenders.department,
          count: sql<number>`count(*)`,
          valuePaise: sql<number>`coalesce(sum(${tenders.amountPaise}), 0)`,
        })
        .from(tenders)
        .where(whereClause)
        .groupBy(tenders.department),
      db
        .selectDistinct({ department: tenders.department, status: tenders.status })
        .from(tenders)
        .where(and(eq(tenders.orgId, orgId), isNull(tenders.deletedAt))),
    ]);

    const summary = summaryRows[0] ?? { matched: 0, totalPaise: 0, approved: 0, pending: 0 };

    return jsonOk(
      {
        items: rows.map((r) => ({
          id: r.id,
          tenderId: r.tenderId,
          name: r.name,
          department: r.department,
          siteName: r.siteName,
          amount: paiseToRupees(r.amountPaise),
          status: r.status,
          applicationDate: r.applicationDate,
        })),
        summary: {
          matched: Number(summary.matched ?? 0),
          totalAmount: paiseToRupees(Number(summary.totalPaise ?? 0)),
          approved: Number(summary.approved ?? 0),
          pending: Number(summary.pending ?? 0),
        },
        byDepartment: byDeptRows.map((d) => ({
          department: d.department,
          count: Number(d.count),
          value: paiseToRupees(Number(d.valuePaise ?? 0)),
        })),
        departments: [...new Set(allDepts.map((d) => d.department).filter(Boolean))].sort(),
        statuses: [...new Set(allDepts.map((d) => d.status).filter(Boolean))].sort(),
        truncated: Number(summary.matched ?? 0) > MAX_REPORT_ROWS,
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "reports_error");
  }
}
