import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { auditLogs, documents, settings, tenders } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError, jsonOk } from "@/server/http";
import { mapDocument } from "@/server/repositories/mappers";
import { buildAuditEntry } from "@/server/services/audit";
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

    const rawCategory = String(formData.get("category") ?? "Other Documents");
    const category = (DOCUMENT_CATEGORIES.includes(rawCategory as DocumentCategory)
      ? rawCategory
      : "Other Documents") as DocumentCategory;
    const title = String(formData.get("title") ?? "").trim() || fileEntry.name;
    const description = String(formData.get("description") ?? "").trim();
    const tenderId = String(formData.get("tenderId") ?? "").trim() || null;
    const source =
      String(formData.get("source") ?? "Upload") === "Generated" ? "Generated" : "Upload";
    const clientLegacyId = String(formData.get("legacyId") ?? "").trim() || null;

    // Pre-check global runtime size cap before buffering file into Workers memory
    const envMaxBytes = await getMaxUploadBytes();
    if (fileEntry.size > envMaxBytes) {
      validateUploadMetadata({
        fileName: fileEntry.name,
        sizeBytes: fileEntry.size,
        maxBytes: envMaxBytes,
      });
    }

    const orgId = session.user.orgId;
    const db = await getDb();
    const arrayBuffer = await fileEntry.arrayBuffer();
    const sha256 = await sha256ArrayBuffer(arrayBuffer);

    // Check duplicate SHA-256, validate tenderId org ownership, and fetch org upload settings in 1 batch.
    const [duplicateRows, tenderRows, settingRows] = await db.batch([
      db
        .select({
          id: documents.id,
          documentId: documents.documentId,
          fileName: documents.fileName,
          title: documents.title,
        })
        .from(documents)
        .where(
          and(eq(documents.orgId, orgId), eq(documents.sha256, sha256), isNull(documents.deletedAt)),
        )
        .limit(1),
      tenderId
        ? db
            .select({ id: tenders.id })
            .from(tenders)
            .where(and(eq(tenders.id, tenderId), eq(tenders.orgId, orgId), isNull(tenders.deletedAt)))
            .limit(1)
        : db.select({ id: tenders.id }).from(tenders).where(sql`0`),
      db
        .select({ valueJson: settings.valueJson })
        .from(settings)
        .where(and(eq(settings.orgId, orgId), eq(settings.key, "org_app_settings")))
        .limit(1),
    ]);

    let orgMaxBytes = envMaxBytes;
    let orgAllowedExtensions: string[] | undefined;
    if (settingRows[0]?.valueJson) {
      try {
        const parsedSettings = JSON.parse(settingRows[0].valueJson) as {
          maxUploadBytes?: unknown;
          allowedExtensions?: unknown;
        };
        if (
          typeof parsedSettings.maxUploadBytes === "number" &&
          Number.isFinite(parsedSettings.maxUploadBytes) &&
          parsedSettings.maxUploadBytes > 0
        ) {
          orgMaxBytes = Math.min(envMaxBytes, parsedSettings.maxUploadBytes);
        }
        if (Array.isArray(parsedSettings.allowedExtensions)) {
          orgAllowedExtensions = parsedSettings.allowedExtensions.filter(
            (e): e is string => typeof e === "string" && e.trim().length > 0,
          );
        }
      } catch {
        /* Fallback to runtime defaults */
      }
    }

    validateUploadMetadata({
      fileName: fileEntry.name,
      sizeBytes: fileEntry.size,
      maxBytes: orgMaxBytes,
      allowedExtensions: orgAllowedExtensions,
    });

    if (tenderId && !tenderRows[0]) {
      throw new ApiError(404, "TENDER_NOT_FOUND", "Linked tender does not exist or is inactive.");
    }
    const duplicate = duplicateRows[0] ?? null;

    const now = new Date().toISOString();
    const id = clientLegacyId || crypto.randomUUID();
    const documentId =
      String(formData.get("documentId") ?? "").trim() ||
      `DOC-${Date.now().toString().slice(-8)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

    const objectKey = buildSafeObjectKey({
      orgId,
      documentId,
      fileName: fileEntry.name,
      prefix: "documents",
    });

    // Step 1: Insert explicit "uploading" state in D1 before touching R2 (no transaction held across R2 I/O)
    await db.insert(documents).values({
      id,
      orgId,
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
          orgId,
          documentId,
          sha256,
          uploadedBy: session.user.id,
        },
      });
    } catch (r2Error) {
      const msg = r2Error instanceof Error ? r2Error.message : "R2 upload failed.";
      await db
        .update(documents)
        .set({
          uploadStatus: "failed",
          uploadError: msg.slice(0, 400),
          updatedAt: new Date().toISOString(),
        })
        .where(and(eq(documents.id, id), eq(documents.orgId, orgId)));
      throw new ApiError(
        502,
        "STORAGE_UPLOAD_FAILED",
        "File could not be saved to cloud storage. Retry the upload.",
      );
    }

    // Step 3: Atomically mark metadata "ready" and append audit log in 1 round-trip
    const auditEntry = buildAuditEntry({
      actor: session.user,
      action: source === "Generated" ? "Document generated" : "Document uploaded",
      module: "Document Center",
      recordId: id,
      description: `${fileEntry.name} (${fileEntry.size} bytes) uploaded to R2.`,
      requestId,
    });

    const [savedRows] = await db.batch([
      db
        .update(documents)
        .set({ uploadStatus: "ready", uploadError: null, updatedAt: new Date().toISOString() })
        .where(and(eq(documents.id, id), eq(documents.orgId, orgId)))
        .returning(),
      db.insert(auditLogs).values(auditEntry),
    ]);

    return jsonOk(
      {
        item: mapDocument(savedRows[0]),
        duplicate,
      },
      { status: 201, requestId },
    );
  } catch (error) {
    return jsonError(error, requestId, "documents_upload_error");
  }
}
