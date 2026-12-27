import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { documents, sdAgreements, workOrders } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk, parseJsonBody } from "@/server/http";
import { mapDocument } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import { getDocumentsBucket } from "@/server/storage/r2";
import { documentRenameSchema } from "@/server/validation/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "documents:read");
    const { id } = await context.params;
    const db = await getDb();
    const row = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, id), eq(documents.orgId, session.user.orgId), isNull(documents.deletedAt)))
      .get();
    if (!row) throw new ApiError(404, "NOT_FOUND", "Document not found.");
    return jsonOk({ item: mapDocument(row) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "documents_get_error");
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "documents:write");
    const { id } = await context.params;
    const body = documentRenameSchema.parse(await parseJsonBody(request));
    const db = await getDb();
    const existing = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, id), eq(documents.orgId, session.user.orgId), isNull(documents.deletedAt)))
      .get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Document not found.");

    // Renames metadata in D1 without copying or moving the R2 object binary.
    const now = new Date().toISOString();
    const updated = await db
      .update(documents)
      .set({
        title: body.title,
        fileName: body.fileName,
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.category !== undefined ? { category: body.category } : {}),
        revision: existing.revision + 1,
        updatedAt: now,
        updatedBy: session.user.id,
      })
      .where(and(eq(documents.id, id), eq(documents.orgId, session.user.orgId)))
      .returning()
      .get();

    await appendAuditLog({
      actor: session.user,
      action: "Document renamed",
      module: "Document Center",
      recordId: id,
      description: `Renamed "${existing.title}" to "${body.title}" (${body.fileName}).`,
      requestId,
    });
    return jsonOk({ item: mapDocument(updated) }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "documents_rename_error");
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "documents:delete");
    const { id } = await context.params;
    const db = await getDb();
    const existing = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, id), eq(documents.orgId, session.user.orgId), isNull(documents.deletedAt)))
      .get();
    if (!existing) throw new ApiError(404, "NOT_FOUND", "Document not found.");

    // Block deletion while active business records still reference this document;
    // unlink it from the agreement/work order first so no dangling references remain.
    const [agreementRefs, workOrderRefs] = await db.batch([
      db
        .select({ count: sql<number>`count(*)` })
        .from(sdAgreements)
        .where(
          and(
            eq(sdAgreements.orgId, session.user.orgId),
            eq(sdAgreements.documentId, existing.id),
            isNull(sdAgreements.deletedAt),
          ),
        ),
      db
        .select({ count: sql<number>`count(*)` })
        .from(workOrders)
        .where(
          and(
            eq(workOrders.orgId, session.user.orgId),
            eq(workOrders.documentId, existing.id),
            isNull(workOrders.deletedAt),
          ),
        ),
    ]);
    if (Number(agreementRefs[0]?.count ?? 0) + Number(workOrderRefs[0]?.count ?? 0) > 0) {
      throw new ApiError(
        409,
        "DOCUMENT_IN_USE",
        "This document is linked to an active agreement or work order. Unlink it before deleting.",
      );
    }

    const now = new Date().toISOString();
    // Explicit pending_delete transition before R2 delete (scoped to orgId)
    await db
      .update(documents)
      .set({ deleteStatus: "pending_delete", updatedAt: now, updatedBy: session.user.id })
      .where(and(eq(documents.id, id), eq(documents.orgId, session.user.orgId)));

    let r2Deleted = false;
    if (existing.objectKey) {
      const otherRef = await db
        .select({ count: sql<number>`count(*)` })
        .from(documents)
        .where(
          and(
            eq(documents.objectKey, existing.objectKey),
            ne(documents.id, id),
            isNull(documents.deletedAt),
          ),
        )
        .get();
      if (Number(otherRef?.count ?? 0) === 0) {
        try {
          const bucket = await getDocumentsBucket();
          await bucket.delete(existing.objectKey);
          r2Deleted = true;
        } catch {
          // Leave pending_delete status so reconciliation can retry R2 cleanup later
          throw new ApiError(
            502,
            "STORAGE_DELETE_FAILED",
            "Could not remove the file from cloud storage. Marked pending deletion for cleanup.",
          );
        }
      }
    }

    await db
      .update(documents)
      .set({
        deletedAt: now,
        deleteStatus: "deleted",
        revision: existing.revision + 1,
        updatedAt: now,
        updatedBy: session.user.id,
      })
      .where(and(eq(documents.id, id), eq(documents.orgId, session.user.orgId)));

    await appendAuditLog({
      actor: session.user,
      action: "Record deleted",
      module: "Document Center",
      recordId: id,
      description: `${existing.fileName} deleted (R2 binary removed: ${r2Deleted}).`,
      requestId,
    });
    return jsonOk({ id, deleted: true, r2Deleted }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "documents_delete_error");
  }
}
