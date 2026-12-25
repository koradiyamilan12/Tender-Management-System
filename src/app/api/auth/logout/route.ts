import { assertSameOrigin } from "@/server/auth/csrf";
import {
  clearAuthCookies,
  destroySessionFromRequest,
  getSessionFromRequest,
} from "@/server/auth/session";
import { createRequestId, jsonError, jsonOk } from "@/server/http";
import { appendAuditLog } from "@/server/services/audit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = createRequestId(request);
  try {
    assertSameOrigin(request);
    const session = await getSessionFromRequest(request);
    await destroySessionFromRequest(request);
    if (session) {
      await appendAuditLog({
        actor: session.user,
        action: "User signed out",
        module: "Authentication",
        recordId: session.user.id,
        description: `${session.user.name} signed out.`,
        requestId,
      }).catch(() => {});
    }
    const response = jsonOk({ signedOut: true }, { requestId });
    clearAuthCookies(response);
    return response;
  } catch (error) {
    return jsonError(error, requestId, "auth_logout_error");
  }
}
