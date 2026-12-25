import { requirePermission } from "@/server/auth/guards";
import { createRequestId, jsonError, jsonOk } from "@/server/http";
import { getDashboardSummary } from "@/server/services/dashboard";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const session = await requirePermission(request, "tenders:read");
    const summary = await getDashboardSummary(session);
    return jsonOk(summary, { requestId });
  } catch (error) {
    return jsonError(error, requestId, "dashboard_summary_error");
  }
}
