import { and, eq, isNull } from "drizzle-orm";
import { getDb, getRawD1 } from "@/db/client";
import { payments } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapPayment } from "@/server/repositories/mappers";
import { buildAuditEntry } from "@/server/services/audit";
import { paymentVerifySchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "payments:verify");
    const { id } = await context.params;
    const body = paymentVerifySchema.parse(await parseJsonBody(request));
    const db = await getDb();

    const existing = await db
      .select()
      .from(payments)
      .where(and(eq(payments.id, id), eq(payments.orgId, session.user.orgId), isNull(payments.deletedAt)))
      .get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Payment not found.");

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

    // Atomic D1 batch with optimistic revision guard prevents concurrent double-verification.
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
          session.user.orgId,
          existing.revision,
        ),
      d1
        .prepare(
          `INSERT INTO audit_logs (id, org_id, log_id, action, module, record_id, description, actor_user_id, user, request_id, previous_value, new_value, changed_fields_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          auditEntry.id,
          auditEntry.orgId,
          auditEntry.logId,
          auditEntry.action,
          auditEntry.module,
          auditEntry.recordId,
          auditEntry.description,
          auditEntry.actorUserId,
          auditEntry.user,
          auditEntry.requestId,
          auditEntry.previousValue,
          auditEntry.newValue,
          auditEntry.changedFieldsJson,
          auditEntry.createdAt,
          auditEntry.updatedAt,
        ),
    ]);

    const changes = (results[0]?.meta as { changes?: number } | undefined)?.changes ?? 0;
    if (changes === 0) {
      throw new ApiError(409, "REVISION_CONFLICT", "Payment was modified concurrently. Refresh and try again.");
    }

    return jsonOk(
      {
        item: mapPayment({
          ...existing,
          paymentStatus: nextPaymentStatus,
          verificationStatus: nextVerificationStatus,
          verifiedBy: session.user.name,
          verifiedByUserId: session.user.id,
          verificationDate: now,
          remarks: nextRemarks,
          revision: existing.revision + 1,
          updatedAt: now,
          updatedBy: session.user.id,
        }),
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "payments_verify_error");
  }
}
