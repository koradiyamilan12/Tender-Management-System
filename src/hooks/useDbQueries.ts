"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiGet } from "@/lib/api/client";
import { API_ENDPOINT_FOR_MODULE, useAppStore } from "@/store/useAppStore";
import type {
  Agreement,
  AnyEntity,
  Approval,
  AuditLog,
  ManagedDocument,
  ModuleKey,
  Notification,
  Payment,
  Tender,
  WorkCompletion,
  WorkOrder,
} from "@/types/domain";

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  hasNextPage?: boolean;
}

export function useDebouncedValue<T>(value: T, delayMs = 200): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export interface AsyncState<T> {
  data: T;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

/**
 * Loads records for a module from the authenticated Cloudflare D1 API.
 */
function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

export function useModuleRecords<T extends AnyEntity>(
  key: ModuleKey,
  options?: { enabled?: boolean },
): AsyncState<T[]> {
  const enabled = options?.enabled ?? true;
  const ready = useAppStore((s) => s.hydrated && s.user !== null);
  const version = useAppStore((s) => s.moduleVersions[key]);
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [manualTick, setManualTick] = useState(0);

  const reload = useCallback(() => setManualTick((t) => t + 1), []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const endpoint = API_ENDPOINT_FOR_MODULE[key];
    // Page through the full result set (server caps pageSize at 100) so module
    // pickers and registers never silently drop records beyond the first page.
    void (async () => {
      const all: T[] = [];
      for (let page = 1; page <= 20; page += 1) {
        const res = await apiGet<PageResult<T>>(
          endpoint,
          { page, pageSize: 100 },
          { signal: controller.signal },
        );
        all.push(...(res.items ?? []));
        if (!res.hasNextPage) break;
      }
      if (!controller.signal.aborted) {
        setData(all);
        setLoading(false);
      }
    })()
      .catch((err) => {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setError(err instanceof Error ? err.message : "Failed to load records.");
          setLoading(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [key, version, manualTick, ready, enabled]);

  return { data, loading, error, reload };
}

export interface TenderDetailPayload {
  item: Tender;
  approvals: Approval[];
  payments: Payment[];
  agreements: Agreement[];
  workOrders: WorkOrder[];
  completions: WorkCompletion[];
  documents: ManagedDocument[];
  activityLogs: AuditLog[];
}

export function useTenderDetail(id: string | undefined, includeActivity: boolean) {
  const ready = useAppStore((s) => s.hydrated && s.user !== null);
  const tendersVersion = useAppStore((s) => s.moduleVersions.tenders);
  const approvalsVersion = useAppStore((s) => s.moduleVersions.approvals);
  const [data, setData] = useState<TenderDetailPayload | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!ready || !id) {
      if (!id) {
        setData(null);
        setLoading(false);
      }
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void apiGet<TenderDetailPayload>(
      `/api/tenders/${id}`,
      { includeActivity: includeActivity ? "1" : undefined },
      { signal: controller.signal },
    )
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setError(err instanceof Error ? err.message : "Failed to load tender details.");
          setLoading(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [id, includeActivity, tendersVersion, approvalsVersion, tick, ready]);

  return { data, loading, error, reload };
}

export function useEntityById<T extends AnyEntity>(
  key: ModuleKey,
  id: string | undefined,
): AsyncState<T | null> {
  const ready = useAppStore((s) => s.hydrated && s.user !== null);
  const version = useAppStore((s) => s.moduleVersions[key]);
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [error, setError] = useState<string | null>(null);
  const [manualTick, setManualTick] = useState(0);

  const reload = useCallback(() => setManualTick((t) => t + 1), []);

  useEffect(() => {
    if (!ready || !id) {
      if (!id) {
        setData(null);
        setLoading(false);
      }
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void apiGet<{ item: T }>(`${API_ENDPOINT_FOR_MODULE[key]}/${id}`, undefined, { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res.item ?? null);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setError(err instanceof Error ? err.message : "Failed to load record.");
          setLoading(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [key, id, version, manualTick, ready]);

  return { data, loading, error, reload };
}

export interface DashboardSummary {
  total: number;
  active: number;
  overdue: number;
  totalValue: number;
  pendingApprovals: number;
  nextDeadlines: Array<{
    id: string;
    name: string;
    tenderId: string;
    deadline: string;
    daysLeft: number;
  }>;
  stageDistribution: Array<{ stage: string; count: number }>;
  paymentSummary: {
    verifiedCount: number;
    pendingCount: number;
    rejectedCount: number;
    verifiedAmount: number;
    pendingAmount: number;
  };
  workProgress: {
    total: number;
    inProgress: number;
    completed: number;
    notStarted: number;
  };
  recentActivity: AuditLog[];
}

const EMPTY_DASHBOARD: DashboardSummary = {
  total: 0,
  active: 0,
  overdue: 0,
  totalValue: 0,
  pendingApprovals: 0,
  nextDeadlines: [],
  stageDistribution: [],
  paymentSummary: {
    verifiedCount: 0,
    pendingCount: 0,
    rejectedCount: 0,
    verifiedAmount: 0,
    pendingAmount: 0,
  },
  workProgress: { total: 0, inProgress: 0, completed: 0, notStarted: 0 },
  recentActivity: [],
};

export function useDashboardSummary(
  initialData?: DashboardSummary,
): AsyncState<DashboardSummary> {
  const ready = useAppStore((s) => s.hydrated && s.user !== null);
  const dataVersion = useAppStore((s) => s.dataVersion);
  const tendersVersion = useAppStore((s) => s.moduleVersions.tenders);
  const approvalsVersion = useAppStore((s) => s.moduleVersions.approvals);
  const [data, setData] = useState<DashboardSummary>(initialData ?? EMPTY_DASHBOARD);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState<string | null>(null);
  const [manualTick, setManualTick] = useState(0);
  const skipInitialFetch = useRef(Boolean(initialData));

  const reload = useCallback(() => setManualTick((t) => t + 1), []);

  useEffect(() => {
    if (!ready) return;
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void apiGet<DashboardSummary>("/api/dashboard", undefined, { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setError(err instanceof Error ? err.message : "Failed to load dashboard summary.");
          setLoading(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [ready, dataVersion, tendersVersion, approvalsVersion, manualTick]);

  return { data, loading, error, reload };
}

export function useAuditLogsPage(options: {
  page: number;
  pageSize: number;
  search: string;
}): AsyncState<PageResult<AuditLog>> {
  const ready = useAppStore((s) => s.hydrated && s.user !== null);
  const auditVersion = useAppStore((s) => s.auditVersion);
  const [data, setData] = useState<PageResult<AuditLog>>({
    items: [],
    total: 0,
    page: 1,
    pageSize: options.pageSize,
    pageCount: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [manualTick, setManualTick] = useState(0);

  const reload = useCallback(() => setManualTick((t) => t + 1), []);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void apiGet<PageResult<AuditLog>>(
      "/api/audit-logs",
      {
        page: options.page,
        pageSize: options.pageSize,
        search: options.search,
      },
      { signal: controller.signal },
    )
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setError(err instanceof Error ? err.message : "Failed to load audit logs.");
          setLoading(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [options.page, options.pageSize, options.search, auditVersion, manualTick, ready]);

  return { data, loading, error, reload };
}

export function useNotificationsData(): AsyncState<Notification[]> {
  const ready = useAppStore((s) => s.hydrated && s.user !== null);
  const notificationsVersion = useAppStore((s) => s.notificationsVersion);
  const [data, setData] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [manualTick, setManualTick] = useState(0);

  const reload = useCallback(() => setManualTick((t) => t + 1), []);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void apiGet<{ items: Notification[]; unreadCount: number }>(
      "/api/notifications",
      undefined,
      { signal: controller.signal },
    )
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res.items ?? []);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setError(err instanceof Error ? err.message : "Failed to load notifications.");
          setLoading(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [notificationsVersion, manualTick, ready]);

  return { data, loading, error, reload };
}
