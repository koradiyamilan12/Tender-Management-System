import "server-only";

export interface PageMeta {
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  hasNextPage: boolean;
}

export function buildPageMeta(totalRaw: unknown, page: number, pageSize: number): PageMeta {
  const total = Number(totalRaw ?? 0);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), pageCount);
  return {
    total,
    page: safePage,
    pageSize,
    pageCount,
    hasNextPage: safePage < pageCount,
  };
}

export function getD1Changes(result: unknown): number {
  return (result as { meta?: { changes?: number } } | undefined)?.meta?.changes ?? 0;
}
