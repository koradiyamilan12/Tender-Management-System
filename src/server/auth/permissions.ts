import type { Role } from "@/types/domain";

export type Permission =
  | "tenders:read"
  | "tenders:write"
  | "tenders:delete"
  | "approvals:read"
  | "approvals:decide"
  | "payments:read"
  | "payments:write"
  | "payments:verify"
  | "payments:delete"
  | "bankGuarantees:read"
  | "bankGuarantees:write"
  | "bankGuarantees:delete"
  | "agreements:read"
  | "agreements:write"
  | "agreements:delete"
  | "workOrders:read"
  | "workOrders:write"
  | "workOrders:delete"
  | "completions:read"
  | "completions:write"
  | "completions:delete"
  | "sites:read"
  | "sites:write"
  | "sites:delete"
  | "supervisors:read"
  | "supervisors:write"
  | "supervisors:delete"
  | "dailyUpdates:read"
  | "dailyUpdates:write"
  | "dailyUpdates:delete"
  | "documents:read"
  | "documents:write"
  | "documents:delete"
  | "notifications:read"
  | "notifications:write"
  | "auditLogs:read"
  | "reports:read"
  | "settings:read"
  | "settings:write"
  | "users:manage"
  | "backups:manage"
  | "migration:run";

export const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  Administrator: new Set<Permission>([
    "tenders:read",
    "tenders:write",
    "tenders:delete",
    "approvals:read",
    "approvals:decide",
    "payments:read",
    "payments:write",
    "payments:verify",
    "payments:delete",
    "bankGuarantees:read",
    "bankGuarantees:write",
    "bankGuarantees:delete",
    "agreements:read",
    "agreements:write",
    "agreements:delete",
    "workOrders:read",
    "workOrders:write",
    "workOrders:delete",
    "completions:read",
    "completions:write",
    "completions:delete",
    "sites:read",
    "sites:write",
    "sites:delete",
    "supervisors:read",
    "supervisors:write",
    "supervisors:delete",
    "dailyUpdates:read",
    "dailyUpdates:write",
    "dailyUpdates:delete",
    "documents:read",
    "documents:write",
    "documents:delete",
    "notifications:read",
    "notifications:write",
    "auditLogs:read",
    "reports:read",
    "settings:read",
    "settings:write",
    "users:manage",
    "backups:manage",
    "migration:run",
  ]),
  Supervisor: new Set<Permission>([
    "tenders:read",
    "approvals:read",
    "payments:read",
    "bankGuarantees:read",
    "agreements:read",
    "workOrders:read",
    "workOrders:write",
    "completions:read",
    "completions:write",
    "sites:read",
    "supervisors:read",
    "dailyUpdates:read",
    "dailyUpdates:write",
    "documents:read",
    "documents:write",
    "notifications:read",
    "notifications:write",
    "reports:read",
    "settings:read",
  ]),
  Viewer: new Set<Permission>([
    "tenders:read",
    "approvals:read",
    "payments:read",
    "bankGuarantees:read",
    "agreements:read",
    "workOrders:read",
    "completions:read",
    "sites:read",
    "supervisors:read",
    "dailyUpdates:read",
    "documents:read",
    "notifications:read",
    "reports:read",
    "settings:read",
  ]),
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function isSupervisorScoped(role: Role, supervisorId?: string | null): boolean {
  return role === "Supervisor" && Boolean(supervisorId);
}
