import { getSessionFromRequest } from "@/server/auth/session";
import { isDemoModeEnabled } from "@/server/cloudflare/env";
import { createRequestId, jsonOk } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = createRequestId(request);
  try {
    const [session, demoMode] = await Promise.all([
      getSessionFromRequest(request),
      isDemoModeEnabled(),
    ]);
    if (!session) {
      return jsonOk(
        { authenticated: false, user: null, csrfToken: null, demoMode },
        { requestId },
      );
    }
    return jsonOk(
      {
        authenticated: true,
        user: session.user,
        csrfToken: session.csrfToken,
        expiresAt: session.expiresAt,
        demoMode,
      },
      { requestId },
    );
  } catch {
    return jsonOk(
      { authenticated: false, user: null, csrfToken: null, demoMode: false },
      { requestId },
    );
  }
}
