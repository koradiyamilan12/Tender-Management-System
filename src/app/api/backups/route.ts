import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { backupHistory } from "@/db/schema";
import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "settings:read");
    const db = await getDb();
    const rows = await db
      .select()
      .from(backupHistory)
      .where(eq(backupHistory.orgId, session.user.orgId))
      .orderBy(desc(backupHistory.createdAt))
      .limit(50)
      .all();

    return jsonOk({ items: rows }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "backups_list_error");
  }
}
