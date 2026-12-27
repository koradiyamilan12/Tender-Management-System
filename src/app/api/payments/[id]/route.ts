import { and, eq, isNull } from "drizzle-orm";
import { getDb, getRawD1 } from "@/db/client";
import { payments, tenders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { prepareConditionalAuditInsert } from "@/server/repositories/audit-sql";
import { mapPayment } from "@/server/repositories/mappers";
import { getD1Changes } from "@/server/repositories/pagination";
import { appendAuditLog, buildAuditEntry } from "@/server/services/audit";
import { paymentInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "payments:write");
    const { id } = await context.params;
    const body = paymentInputSchema.parse(await parseJsonBody(request));
    const orgId = session.user.orgId;
    const db = await getDb();

    const [existingRows, tenderRows] = await db.batch([
      db
        .select({
          id: payments.id,
          revision: payments.revision,
          paymentStatus: payments.paymentStatus,
        })
        .from(payments)
        .where(and(eq(payments.id, id), eq(payments.orgId, orgId), isNull(payments.deletedAt)))
        .limit(1),
      db
        .select({ id: tenders.id, name: tenders.name })
        .from(tenders)
        .where(and(eq(tenders.id, body.tenderId), eq(tenders.orgId, orgId), isNull(tenders.deletedAt)))
        .limit(1),
    ]);

    const existing = existingRows[0];
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Payment not found.");
    const tender = tenderRows[0];
    if (!tender) throw new ApiError(404, "TENDER_NOT_FOUND", "Linked tender does not exist.");
    if (body.paymentStatus === "Verified" && existing.paymentStatus !== "Verified") {
      throw new ApiError(
        400,
        "INVALID_STATUS",
        "Use the payment verification endpoint to mark a payment as Verified.",
      );
    }

    const expectedRev = body.expectedRevision ?? existing.revision;
    const now = new Date().toISOString();

    const updated = await db
      .update(payments)
      .set({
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
        // Preserve Verified state unless explicitly re-verified via /verify
        paymentStatus: existing.paymentStatus === "Verified" ? "Verified" : body.paymentStatus,
        remarks: body.remarks,
        revision: expectedRev + 1,
        updatedAt: now,
        updatedBy: session.user.id,
      })
      .where(
        and(
          eq(payments.id, id),
          eq(payments.orgId, orgId),
          eq(payments.revision, expectedRev),
          isNull(payments.deletedAt),
        ),
      )
      .returning()
      .get();

    if (!updated) {
      throw new ApiError(409, "REVISION_CONFLICT", "Payment modified concurrently.");
    }

    await appendAuditLog({
      actor: session.user,
      action: "Payment updated",
      module: "Fee / EMD",
      recordId: id,
      description: `${body.paymentId} updated.`,
      requestId,
    });

    return jsonOk({ item: mapPayment(updated, { tenderName: tender.name }) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "payments_update_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "payments:delete");
    const { id } = await context.params;
    const d1 = await getRawD1();
    const now = new Date().toISOString();

    const audit = buildAuditEntry({
      actor: session.user,
      action: "Record deleted",
      module: "Fee / EMD",
      recordId: id,
      description: `Payment ${id} deleted.`,
      requestId,
    });

    const results = await d1.batch([
      d1
        .prepare(
          `UPDATE payments
           SET deleted_at = ?, updated_at = ?, updated_by = ?, revision = revision + 1
           WHERE id = ? AND org_id = ? AND deleted_at IS NULL`,
        )
        .bind(now, now, session.user.id, id, session.user.orgId),
      prepareConditionalAuditInsert(d1, audit),
    ]);

    if (getD1Changes(results[0]) === 0) {
      throw new ApiError(404, "NOT_FOUND", "Payment not found.");
    }

    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "payments_delete_error");
  }
}
