import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { sdAgreements, tenders } from "@/db/schema";
import { rupeesToPaise } from "@/lib/money";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapAgreement } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import { agreementInputSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "agreements:write");
    const { id } = await context.params;
    const body = agreementInputSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const existing = await db.select().from(sdAgreements).where(and(eq(sdAgreements.id, id), eq(sdAgreements.orgId, session.user.orgId), isNull(sdAgreements.deletedAt))).get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Agreement not found.");
    const tender = await db.select({ name: tenders.name, department: tenders.department }).from(tenders).where(eq(tenders.id, body.tenderId)).get();
    const now = new Date().toISOString();
    await db.update(sdAgreements).set({
      agreementId: body.agreementId,
      tenderId: body.tenderId,
      tenderName: tender?.name ?? existing.tenderName,
      agreementNumber: body.agreementNumber,
      agreementDate: body.agreementDate,
      securityDepositPaise: rupeesToPaise(body.securityDeposit),
      startDate: body.startDate,
      endDate: body.endDate,
      contractorName: body.contractorName,
      department: tender?.department ?? existing.department,
      approvalStatus: body.approvalStatus,
      remarks: body.remarks,
      revision: existing.revision + 1,
      updatedAt: now,
      updatedBy: session.user.id,
    }).where(and(eq(sdAgreements.id, id), eq(sdAgreements.orgId, session.user.orgId)));
    await appendAuditLog({ actor: session.user, action: "SD Agreement updated", module: "SD Agreements", recordId: id, description: `${body.agreementId} updated.`, requestId });
    const updated = await db.select().from(sdAgreements).where(eq(sdAgreements.id, id)).get();
    return jsonOk({ item: mapAgreement(updated!) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "agreements_update_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "agreements:delete");
    const { id } = await context.params;
    const db = await getDb();
    const existing = await db.select().from(sdAgreements).where(and(eq(sdAgreements.id, id), eq(sdAgreements.orgId, session.user.orgId), isNull(sdAgreements.deletedAt))).get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Agreement not found.");
    const now = new Date().toISOString();
    await db.update(sdAgreements).set({ deletedAt: now, updatedAt: now, updatedBy: session.user.id }).where(eq(sdAgreements.id, id));
    await appendAuditLog({ actor: session.user, action: "Record deleted", module: "SD Agreements", recordId: id, description: `${existing.agreementId} deleted.`, requestId });
    return jsonOk({ id, deleted: true }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "agreements_delete_error");
  }
}
