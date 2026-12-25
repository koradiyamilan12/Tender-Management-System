/**
 * Currency helpers using integer minor units (paise) for INR.
 * 1 INR = 100 paise. Eliminates floating-point drift in D1 storage and totals.
 */

export const MINOR_UNIT_FACTOR = 100;

export function rupeesToPaise(rupees: number | string | null | undefined): number {
  const num = typeof rupees === "string" ? Number(rupees) : rupees ?? 0;
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * MINOR_UNIT_FACTOR);
}

export function paiseToRupees(paise: number | null | undefined): number {
  if (paise === null || paise === undefined || !Number.isFinite(paise)) return 0;
  return Math.round(paise) / MINOR_UNIT_FACTOR;
}

export function formatInrFromPaise(
  paise: number | null | undefined,
  options?: { maximumFractionDigits?: number },
): string {
  const rupees = paiseToRupees(paise);
  const hasDecimals = Math.abs(Math.round(paise ?? 0) % MINOR_UNIT_FACTOR) > 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: options?.maximumFractionDigits ?? (hasDecimals ? 2 : 0),
  }).format(rupees);
}
