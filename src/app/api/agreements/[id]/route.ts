import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, getRawD1 } from "@/db/client";
import { documents, sdAgreements, tenders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { prepareConditionalAuditInsert } from "@/server/repositories/audit-sql";
import { mapAgreement } from "@/server/repositories/mappers";
import { getD1Changes } from "@/server/repositories/pagination";
import { appendAuditLog, buildAuditEntry } from "@/server/services/audit";
import { agreementInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "agreements:write");
    const { id } = await context.params;
    const body = agreementInputSchema.parse(await parseJsonBody(request));
    const orgId = session.user.orgId;
    const db = await getDb();

    const [existingRows, tenderRows, docRows] = await db.batch([
      db
        .select({
          id: sdAgreements.id,
          revision: sdAgreements.revision,
          documentId: sdAgreements.documentId,
        })
        .from(sdAgreements)
        .where(and(eq(sdAgreements.id, id), eq(sdAgreements.orgId, orgId), isNull(sdAgreements.deletedAt)))
        .limit(1),
      db
        .select({ id: tenders.id, name: tenders.name, department: tenders.department })
        .from(tenders)
        .where(and(eq(tenders.id, body.tenderId), eq(tenders.orgId, orgId), isNull(tenders.deletedAt)))
        .limit(1),
      body.documentId
        ? db
            .select({ id: documents.id })
            .from(documents)
            .where(and(eq(documents.id, body.documentId), eq(documents.orgId, orgId), isNull(documents.deletedAt)))
            .limit(1)
        : db.select({ id: documents.id }).from(documents).where(sql`0`),
    ]);

    const existing = existingRows[0];
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Agreement not found.");
    const tender = tenderRows[0];
    if (!tender) throw new ApiError(404, "TENDER_NOT_FOUND", "Linked tender does not exist.");
    if (body.documentId && !docRows[0] && body.documentId !== existing.documentId) {
      throw new ApiError(400, "INVALID_DOCUMENT", "Linked document does not exist or is inactive.");
    }

    const expectedRev = body.expectedRevision ?? existing.revision;
    const now = new Date().toISOString();
    const updated = await db
      .update(sdAgreements)
      .set({
        agreementId: body.agreementId,
        tenderId: tender.id,
        agreementNumber: body.agreementNumber,
        agreementDate: body.agreementDate,
        securityDepositPaise: rupeesToPaise(body.securityDeposit),
        startDate: body.startDate,
        endDate: body.endDate,
        contractorName: body.contractorName,
        approvalStatus: body.approvalStatus,
        remarks: body.remarks,
        ...(body.documentId !== undefined ? { documentId: body.documentId ?? null } : {}),
        revision: expectedRev + 1,
        updatedAt: now,
        updatedBy: session.user.id,
      })
      .where(
        and(
          eq(sdAgreements.id, id),
          eq(sdAgreements.orgId, orgId),
          eq(sdAgreements.revision, expectedRev),
          isNull(sdAgreements.deletedAt),
        ),
      )
      .returning()
      .get();

    if (!updated) {
      throw new ApiError(409, "REVISION_CONFLICT", "Agreement modified concurrently. Refresh and retry.");
    }

    await appendAuditLog({
      actor: session.user,
      action: "SD Agreement updated",
      module: "SD Agreements",
      recordId: id,
      description: `${body.agreementId} updated.`,
      requestId,
    });

    return jsonOk(
      {
        item: mapAgreement(updated, {
          tenderName: tender.name,
          department: tender.department,
        }),
      },
      { requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "agreements_update_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "agreements:delete");
    const { id } = await context.params;
    const d1 = await getRawD1();
    const now = new Date().toISOString();

    const audit = buildAuditEntry({
      actor: session.user,
      action: "Record deleted",
      module: "SD Agreements",
      recordId: id,
      description: `Agreement ${id} deleted.`,
      requestId,
    });

    const results = await d1.batch([
      d1
        .prepare(
          `UPDATE sd_agreements
           SET deleted_at = ?, updated_at = ?, updated_by = ?, revision = revision + 1
           WHERE id = ? AND org_id = ? AND deleted_at IS NULL`,
        )
        .bind(now, now, session.user.id, id, session.user.orgId),
      prepareConditionalAuditInsert(d1, audit),
    ]);

    if (getD1Changes(results[0]) === 0) {
      throw new ApiError(404, "NOT_FOUND", "Agreement not found.");
    }

    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "agreements_delete_error");
  }
}
