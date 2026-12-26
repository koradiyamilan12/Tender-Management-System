import { and, eq, isNull } from "drizzle-orm";
import { getDb, getRawD1 } from "@/db/client";
import { bankGuarantees, tenders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { prepareConditionalAuditInsert } from "@/server/repositories/audit-sql";
import { mapBankGuarantee } from "@/server/repositories/mappers";
import { getD1Changes } from "@/server/repositories/pagination";
import { appendAuditLog, buildAuditEntry } from "@/server/services/audit";
import { bankGuaranteeSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "bankGuarantees:write");
    const { id } = await context.params;
    const body = bankGuaranteeSchema.parse(await parseJsonBody(request));
    const orgId = session.user.orgId;
    const db = await getDb();

    const [existingRows, tenderRows] = await db.batch([
      db
        .select({ id: bankGuarantees.id, revision: bankGuarantees.revision })
        .from(bankGuarantees)
        .where(and(eq(bankGuarantees.id, id), eq(bankGuarantees.orgId, orgId), isNull(bankGuarantees.deletedAt)))
        .limit(1),
      db
        .select({ id: tenders.id, name: tenders.name })
        .from(tenders)
        .where(and(eq(tenders.id, body.tenderId), eq(tenders.orgId, orgId), isNull(tenders.deletedAt)))
        .limit(1),
    ]);
    const existing = existingRows[0];
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Bank guarantee not found.");
    const tender = tenderRows[0];
    if (!tender) throw new ApiError(404, "TENDER_NOT_FOUND", "Linked tender does not exist.");

    const expectedRev = body.expectedRevision ?? existing.revision;
    const now = new Date().toISOString();

    const updated = await db
      .update(bankGuarantees)
      .set({
        guaranteeId: body.guaranteeId,
        guaranteeNumber: body.guaranteeNumber,
        tenderId: tender.id,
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
        revision: expectedRev + 1,
        updatedAt: now,
        updatedBy: session.user.id,
      })
      .where(
        and(
          eq(bankGuarantees.id, id),
          eq(bankGuarantees.orgId, orgId),
          eq(bankGuarantees.revision, expectedRev),
          isNull(bankGuarantees.deletedAt),
        ),
      )
      .returning()
      .get();

    if (!updated) {
      throw new ApiError(409, "REVISION_CONFLICT", "Record modified concurrently. Refresh and retry.");
    }

    await appendAuditLog({
      actor: session.user,
      action: "Bank guarantee updated",
      module: "Bank Guarantees",
      recordId: id,
      description: `${body.guaranteeNumber} was updated.`,
      requestId,
    });

    return jsonOk({ item: mapBankGuarantee(updated, { tenderName: tender.name }) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "bg_update_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "bankGuarantees:delete");
    const { id } = await context.params;
    const d1 = await getRawD1();
    const now = new Date().toISOString();

    const audit = buildAuditEntry({
      actor: session.user,
      action: "Record deleted",
      module: "Bank Guarantees",
      recordId: id,
      description: `Bank guarantee ${id} was deleted.`,
      requestId,
    });

    const results = await d1.batch([
      d1
        .prepare(
          `UPDATE bank_guarantees
           SET deleted_at = ?, updated_at = ?, updated_by = ?, revision = revision + 1
           WHERE id = ? AND org_id = ? AND deleted_at IS NULL`,
        )
        .bind(now, now, session.user.id, id, session.user.orgId),
      prepareConditionalAuditInsert(d1, audit),
    ]);

    if (getD1Changes(results[0]) === 0) {
      throw new ApiError(404, "NOT_FOUND", "Bank guarantee not found.");
    }

    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "bg_delete_error");
  }
}
