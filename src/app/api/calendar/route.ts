import { getDb } from "@/db/client";
import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk } from "@/server/http";
import { loadCalendarAppData } from "@/server/services/calendar-data";
import { buildCalendarEvents } from "@/utils/calendar";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "tenders:read");
    const db = await getDb();
    const data = await loadCalendarAppData(db, session.user.orgId);
    const events = buildCalendarEvents(data);

    return jsonOk({ events }, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "calendar_error");
  }
}
