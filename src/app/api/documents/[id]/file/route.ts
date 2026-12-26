import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { documents } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { ApiError, createRequestId, jsonError } from "@/server/http";
import {
  canPreviewInline,
  getDocumentsBucket,
  safeContentDisposition,
} from "@/server/storage/r2";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "documents:read");
    const { id } = await context.params;
    const url = new URL(request.url);
    const forceDownload = url.searchParams.get("download") === "1";

    const db = await getDb();
    const doc = await db
      .select({
        objectKey: documents.objectKey,
        uploadStatus: documents.uploadStatus,
        mimeType: documents.mimeType,
        fileName: documents.fileName,
        sha256: documents.sha256,
      })
      .from(documents)
      .where(
        and(
          eq(documents.id, id),
          eq(documents.orgId, session.user.orgId),
          isNull(documents.deletedAt),
        ),
      )
      .get();

    if (!doc) throw new ApiError(404, "NOT_FOUND", "Document not found.");
    if (!doc.objectKey || doc.uploadStatus !== "ready") {
      throw new ApiError(
        404,
        "BINARY_UNAVAILABLE",
        "The file binary is not available in cloud storage for this document.",
      );
    }

    const bucket = await getDocumentsBucket();
    const object = await bucket.get(doc.objectKey);
    if (!object) {
      await db
        .update(documents)
        .set({ uploadStatus: "missing", updatedAt: new Date().toISOString() })
        .where(and(eq(documents.id, id), eq(documents.orgId, session.user.orgId)));
      throw new ApiError(404, "OBJECT_MISSING", "File binary could not be located in R2 storage.");
    }

    const disposition =
      forceDownload || !canPreviewInline(doc.mimeType) ? "attachment" : "inline";

    const headers = new Headers();
    headers.set("Content-Type", doc.mimeType || "application/octet-stream");
    headers.set("Content-Disposition", safeContentDisposition(doc.fileName, disposition));
    headers.set("Content-Length", String(object.size));
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Cache-Control", "private, no-store, max-age=0");
    headers.set("X-Request-Id", requestId);
    if (doc.sha256) headers.set("X-Content-SHA256", doc.sha256);

    // Stream the R2 object body directly without buffering the whole file in Workers memory.
    return new Response(object.body as unknown as BodyInit, { status: 200, headers });
  } catch (error) {
    return jsonError(error, requestId, "documents_file_error");
  }
}
