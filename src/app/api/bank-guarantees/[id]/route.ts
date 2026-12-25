import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { bankGuarantees, tenders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapBankGuarantee } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import { bankGuaranteeSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "bankGuarantees:write");
    const { id } = await context.params;
    const body = bankGuaranteeSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const existing = await db
      .select()
      .from(bankGuarantees)
      .where(and(eq(bankGuarantees.id, id), eq(bankGuarantees.orgId, session.user.orgId), isNull(bankGuarantees.deletedAt)))
      .get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Bank guarantee not found.");
    if (body.expectedRevision !== undefined && body.expectedRevision !== existing.revision) {
      throw new ApiError(409, "REVISION_CONFLICT", "Record modified concurrently. Refresh and retry.");
    }
    const tender = await db
      .select({ id: tenders.id, name: tenders.name })
      .from(tenders)
      .where(and(eq(tenders.id, body.tenderId), eq(tenders.orgId, session.user.orgId)))
      .get();

    const now = new Date().toISOString();
    await db
      .update(bankGuarantees)
      .set({
        guaranteeId: body.guaranteeId,
        guaranteeNumber: body.guaranteeNumber,
        tenderId: body.tenderId,
        tenderName: tender?.name ?? existing.tenderName,
        guaranteeType: body.guaranteeType,
        beneficiary: body.beneficiary,
        applicant: body.applicant,
        issuingBank: body.issuingBank,
        bankBranch: body.bankBranch,
        guaranteeAmountPaise: rupeesToPaise(body.guaranteeAmount),
        issueDate: body.issueDate,
        expiryDate: body.expiryDate,
        claimExpiryDate: body.claimExpiryDate,
        status: body.status,
        confirmationStatus: body.confirmationStatus,
        remarks: body.remarks,
        revision: existing.revision + 1,
        updatedAt: now,
        updatedBy: session.user.id,
      })
      .where(and(eq(bankGuarantees.id, id), eq(bankGuarantees.orgId, session.user.orgId)));

    await appendAuditLog({
      actor: session.user,
      action: "Bank guarantee updated",
      module: "Bank Guarantees",
      recordId: id,
      description: `${body.guaranteeNumber} was updated.`,
      requestId,
    });
    const updated = await db.select().from(bankGuarantees).where(eq(bankGuarantees.id, id)).get();
    return jsonOk({ item: mapBankGuarantee(updated!) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "bg_update_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "bankGuarantees:delete");
    const { id } = await context.params;
    const db = await getDb();
    const existing = await db
      .select()
      .from(bankGuarantees)
      .where(and(eq(bankGuarantees.id, id), eq(bankGuarantees.orgId, session.user.orgId), isNull(bankGuarantees.deletedAt)))
      .get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Bank guarantee not found.");
    const now = new Date().toISOString();
    await db
      .update(bankGuarantees)
      .set({ deletedAt: now, updatedAt: now, updatedBy: session.user.id, revision: existing.revision + 1 })
      .where(and(eq(bankGuarantees.id, id), eq(bankGuarantees.orgId, session.user.orgId)));
    await appendAuditLog({
      actor: session.user,
      action: "Record deleted",
      module: "Bank Guarantees",
      recordId: id,
      description: `${existing.guaranteeNumber} was deleted.`,
      requestId,
    });
    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "bg_delete_error");
  }
}
