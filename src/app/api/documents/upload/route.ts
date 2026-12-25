import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { documents } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk } from "@/server/http";
import { mapDocument } from "@/server/repositories/mappers";
import { appendAuditLog } from "@/server/services/audit";
import {
  buildSafeObjectKey,
  getDocumentsBucket,
  getMaxUploadBytes,
  sha256ArrayBuffer,
  validateUploadMetadata,
} from "@/server/storage/r2";
import { DOCUMENT_CATEGORIES, type DocumentCategory } from "@/types/domain";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "documents:write");
    const contentType = request.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("multipart/form-data")) {
      throw new ApiError(400, "INVALID_CONTENT_TYPE", "Upload must use multipart/form-data.");
    }

    const formData = await request.formData();
    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      throw new ApiError(400, "MISSING_FILE", "No file was included in the upload.");
    }

    const maxBytes = await getMaxUploadBytes();
    validateUploadMetadata({
      fileName: fileEntry.name,
      sizeBytes: fileEntry.size,
      maxBytes,
    });

    const rawCategory = String(formData.get("category") ?? "Other Documents");
    const category = (DOCUMENT_CATEGORIES.includes(rawCategory as DocumentCategory)
      ? rawCategory
      : "Other Documents") as DocumentCategory;
    const title = String(formData.get("title") ?? "").trim() || fileEntry.name;
    const description = String(formData.get("description") ?? "").trim();
    const tenderId = String(formData.get("tenderId") ?? "").trim() || null;
    const source = String(formData.get("source") ?? "Upload") === "Generated" ? "Generated" : "Upload";
    const clientLegacyId = String(formData.get("legacyId") ?? "").trim() || null;

    const arrayBuffer = await fileEntry.arrayBuffer();
    const sha256 = await sha256ArrayBuffer(arrayBuffer);

    const db = await getDb();
    const duplicate = await db
      .select({
        id: documents.id,
        documentId: documents.documentId,
        fileName: documents.fileName,
        title: documents.title,
      })
      .from(documents)
      .where(
        and(
          eq(documents.orgId, session.user.orgId),
          eq(documents.sha256, sha256),
          isNull(documents.deletedAt),
        ),
      )
      .get();

    const now = new Date().toISOString();
    const id = clientLegacyId || crypto.randomUUID();
    const documentId =
      String(formData.get("documentId") ?? "").trim() ||
      `DOC-${Date.now().toString().slice(-8)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

    const objectKey = buildSafeObjectKey({
      orgId: session.user.orgId,
      documentId,
      fileName: fileEntry.name,
      prefix: "documents",
    });

    // Step 1: Insert explicit "uploading" state in D1 so partial failures are traceable
    await db.insert(documents).values({
      id,
      orgId: session.user.orgId,
      documentId,
      tenderId,
      title,
      originalFileName: fileEntry.name,
      fileName: fileEntry.name,
      objectKey,
      mimeType: fileEntry.type || "application/octet-stream",
      sizeBytes: fileEntry.size,
      sha256,
      category,
      source,
      description,
      uploadStatus: "uploading",
      deleteStatus: "active",
      uploadError: null,
      uploadedAt: now,
      revision: 1,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: session.user.id,
      updatedBy: session.user.id,
    });

    // Step 2: Upload binary to private R2 bucket
    try {
      const bucket = await getDocumentsBucket();
      await bucket.put(objectKey, arrayBuffer, {
        httpMetadata: {
          contentType: fileEntry.type || "application/octet-stream",
        },
        customMetadata: {
          orgId: session.user.orgId,
          documentId,
          sha256,
          uploadedBy: session.user.id,
        },
      });
    } catch (r2Error) {
      const msg = r2Error instanceof Error ? r2Error.message : "R2 upload failed.";
      await db
        .update(documents)
        .set({ uploadStatus: "failed", uploadError: msg.slice(0, 400), updatedAt: new Date().toISOString() })
        .where(eq(documents.id, id));
      throw new ApiError(502, "STORAGE_UPLOAD_FAILED", "File could not be saved to cloud storage. Retry the upload.");
    }

    // Step 3: Mark D1 metadata ready
    const saved = await db
      .update(documents)
      .set({ uploadStatus: "ready", uploadError: null, updatedAt: new Date().toISOString() })
      .where(eq(documents.id, id))
      .returning()
      .get();

    await appendAuditLog({
      actor: session.user,
      action: source === "Generated" ? "Document generated" : "Document uploaded",
      module: "Document Center",
      recordId: id,
      description: `${fileEntry.name} (${fileEntry.size} bytes) uploaded to R2.`,
      requestId,
    });

    return jsonOk(
      {
        item: mapDocument(saved),
        duplicate: duplicate ?? null,
      },
      { status: 201, requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "documents_upload_error");
  }
}
