import type { AuditFieldChange } from "@/types/domain";

const IGNORED_DIFF_KEYS = new Set(["checksum", "updatedAt", "revision"]);

function valuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a === "object") {
    try {
      return JSON.stringify(a) === JSON.stringify(b);
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Computes changed-field audit diff for record updates so we preserve exact
 * before/after values for every modified field without duplicating unchanged
 * fields on every edit.
 */
export function buildAuditUpdateDiff(
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
): {
  changedFields: AuditFieldChange[];
  previousValue?: string;
  newValue?: string;
} {
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
  const changedFields: AuditFieldChange[] = [];
  const beforeObj: Record<string, unknown> = {};
  const afterObj: Record<string, unknown> = {};

  for (const field of keys) {
    if (IGNORED_DIFF_KEYS.has(field)) continue;
    const before = previous[field];
    const after = next[field];
    if (!valuesEqual(before, after)) {
      changedFields.push({ field, before, after });
      if (before !== undefined) beforeObj[field] = before;
      if (after !== undefined) afterObj[field] = after;
    }
  }

  if (changedFields.length === 0) {
    return { changedFields };
  }

  return {
    changedFields,
    previousValue: JSON.stringify(beforeObj),
    newValue: JSON.stringify(afterObj),
  };
}

