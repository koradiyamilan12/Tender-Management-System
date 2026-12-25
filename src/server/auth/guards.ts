import "server-only";
import { ApiError } from "@/server/http";
import { assertCsrfToken } from "./csrf";
import { hasPermission, type Permission } from "./permissions";
import { getSessionFromRequest, type AuthenticatedSession } from "./session";

export async function requireAuth(request: Request): Promise<AuthenticatedSession> {
  const session = await getSessionFromRequest(request);
  if (!session) {
    throw new ApiError(401, "UNAUTHORIZED", "Authentication required. Please sign in.");
  }
  return session;
}

export async function requirePermission(
  request: Request,
  permission: Permission,
  options?: { csrf?: boolean },
): Promise<AuthenticatedSession> {
  const session = await requireAuth(request);
  const method = request.method.toUpperCase();
  const shouldCheckCsrf = options?.csrf ?? !["GET", "HEAD", "OPTIONS"].includes(method);
  if (shouldCheckCsrf) {
    assertCsrfToken(request, session.csrfToken);
  }
  if (!hasPermission(session.user.role, permission)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "You do not have permission to perform this action.",
    );
  }
  return session;
}
