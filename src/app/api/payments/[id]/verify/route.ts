import { and, eq, isNull } from "drizzle-orm";
import { getDb, getRawD1 } from "@/db/client";
import { payments, tenders } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { prepareConditionalAuditInsert } from "@/server/repositories/audit-sql";
import { mapPayment } from "@/server/repositories/mappers";
import { getD1Changes } from "@/server/repositories/pagination";
import { buildAuditEntry } from "@/server/services/audit";
import { paymentVerifySchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "payments:verify");
    const { id } = await context.params;
    const body = paymentVerifySchema.parse(await parseJsonBody(request));
    const orgId = session.user.orgId;
    const db = await getDb();

    const existingRow = await db
      .select({
        row: payments,
        tenderName: tenders.name,
      })
      .from(payments)
      .innerJoin(
        tenders,
        and(eq(tenders.orgId, payments.orgId), eq(tenders.id, payments.tenderId)),
      )
      .where(and(eq(payments.id, id), eq(payments.orgId, orgId), isNull(payments.deletedAt)))
      .get();

    if (!existingRow) throw new ApiError(404, "NOT_FOUND", "Payment not found.");
    const existing = existingRow.row;

    if (body.expectedRevision !== undefined && body.expectedRevision !== existing.revision) {
      throw new ApiError(
        409,
        "REVISION_CONFLICT",
        "Payment was modified concurrently. Refresh and try again.",
      );
    }

    const expectedRev = body.expectedRevision ?? existing.revision;
    const now = new Date().toISOString();
    const nextPaymentStatus = body.approved ? "Verified" : "Rejected";
    const nextVerificationStatus = body.approved ? "Approved" : "Rejected";
    const nextRemarks = body.remarks ?? existing.remarks;

    const auditEntry = buildAuditEntry({
      actor: session.user,
      action: body.approved ? "Payment verified" : "Payment rejected",
      module: "Fee / EMD",
      recordId: id,
      description: `${existing.paymentId} was explicitly ${body.approved ? "verified" : "rejected"} by ${session.user.name}.`,
      requestId,
      previousValue: JSON.stringify({ paymentStatus: existing.paymentStatus }),
      newValue: JSON.stringify({ paymentStatus: nextPaymentStatus }),
    });

    // Atomic D1 batch: audit log ONLY inserted if the conditional UPDATE modified 1 row.
    const d1 = await getRawD1();
    const results = await d1.batch([
      d1
        .prepare(
          `UPDATE payments
           SET payment_status = ?, verification_status = ?, verified_by = ?, verified_by_user_id = ?,
               verification_date = ?, remarks = ?, revision = revision + 1, updated_at = ?, updated_by = ?
           WHERE id = ? AND org_id = ? AND revision = ? AND deleted_at IS NULL`,
        )
        .bind(
          nextPaymentStatus,
          nextVerificationStatus,
          session.user.name,
          session.user.id,
          now,
          nextRemarks,
          now,
          session.user.id,
          id,
          orgId,
          expectedRev,
        ),
      prepareConditionalAuditInsert(d1, auditEntry),
    ]);

    if (getD1Changes(results[0]) === 0) {
      throw new ApiError(
        409,
        "REVISION_CONFLICT",
        "Payment was modified concurrently. Refresh and try again.",
      );
    }

    return jsonOk(
      {
        item: mapPayment(
          {
            ...existing,
            paymentStatus: nextPaymentStatus,
            verificationStatus: nextVerificationStatus,
            verifiedBy: session.user.name,
            verifiedByUserId: session.user.id,
            verificationDate: now,
            remarks: nextRemarks,
            revision: expectedRev + 1,
            updatedAt: now,
            updatedBy: session.user.id,
          },
          { tenderName: existingRow.tenderName },
        ),
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "payments_verify_error");
  }
}
