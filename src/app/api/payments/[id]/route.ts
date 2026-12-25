import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { payments, tenders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapPayment } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import { paymentInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "payments:write");
    const { id } = await context.params;
    const body = paymentInputSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const existing = await db
      .select()
      .from(payments)
      .where(and(eq(payments.id, id), eq(payments.orgId, session.user.orgId), isNull(payments.deletedAt)))
      .get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Payment not found.");
    if (body.expectedRevision !== undefined && body.expectedRevision !== existing.revision) {
      throw new ApiError(409, "REVISION_CONFLICT", "Payment modified concurrently.");
    }
    const tender = await db
      .select({ id: tenders.id, name: tenders.name })
      .from(tenders)
      .where(and(eq(tenders.id, body.tenderId), eq(tenders.orgId, session.user.orgId)))
      .get();

    const now = new Date().toISOString();
    await db
      .update(payments)
      .set({
        paymentId: body.paymentId,
        tenderId: body.tenderId,
        tenderName: tender?.name ?? existing.tenderName,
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
        revision: existing.revision + 1,
        updatedAt: now,
        updatedBy: session.user.id,
      })
      .where(and(eq(payments.id, id), eq(payments.orgId, session.user.orgId)));
    await appendAuditLog({
      actor: session.user,
      action: "Payment updated",
      module: "Fee / EMD",
      recordId: id,
      description: `${body.paymentId} updated.`,
      requestId,
    });
    const updated = await db.select().from(payments).where(eq(payments.id, id)).get();
    return jsonOk({ item: mapPayment(updated!) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "payments_update_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "payments:delete");
    const { id } = await context.params;
    const db = await getDb();
    const existing = await db
      .select()
      .from(payments)
      .where(and(eq(payments.id, id), eq(payments.orgId, session.user.orgId), isNull(payments.deletedAt)))
      .get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Payment not found.");
    const now = new Date().toISOString();
    await db
      .update(payments)
      .set({ deletedAt: now, updatedAt: now, updatedBy: session.user.id, revision: existing.revision + 1 })
      .where(and(eq(payments.id, id), eq(payments.orgId, session.user.orgId)));
    await appendAuditLog({
      actor: session.user,
      action: "Record deleted",
      module: "Fee / EMD",
      recordId: id,
      description: `${existing.paymentId} deleted.`,
      requestId,
    });
    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "payments_delete_error");
  }
}
