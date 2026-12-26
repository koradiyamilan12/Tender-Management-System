"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Button,
  EmptyState,
  ErrorState,
  PageHeader,
  Panel,
  SearchInput,
  StatusBadge,
} from "@/components/common";
import { InlineLoader, TableRowsSkeleton } from "@/components/loading/Skeletons";
import { useDebouncedValue } from "@/hooks/useDbQueries";
import { apiGet } from "@/lib/api/client";
import { useAppStore } from "@/store/useAppStore";
import type { Approval } from "@/types/domain";
import { dateTime } from "@/utils/format";

const PAGE_SIZE = 25;

interface ApprovalRow extends Approval {
  tenderCode: string | null;
  tenderName: string | null;
  tenderDbId: string | null;
}

export function ApprovalsView() {
  const approvalsVersion = useAppStore((s) => s.moduleVersions.approvals);
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 200);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<ApprovalRow[]>([]);
  const [total, setTotal] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiGet<{
        items: ApprovalRow[];
        total: number;
        pageCount: number;
      }>("/api/approvals", {
        page,
        pageSize: PAGE_SIZE,
        search: debouncedQuery || undefined,
      });
      setRows(res.items ?? []);
      setTotal(res.total ?? 0);
      setPageCount(res.pageCount ?? 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load approvals.");
    } finally {
      setLoading(false);
    }
  }, [page, debouncedQuery]);

  useEffect(() => {
    void reload();
  }, [reload, approvalsVersion]);

  const safePage = Math.min(page, pageCount);

  return (
    <>
      <PageHeader
        title="Approvals"
        description="Every approval, rejection, and change request is recorded here. Open a tender to approve or reject its current stage."
      />
      <Panel
        title="Approval History"
        subtitle={`${total} record${total === 1 ? "" : "s"}`}
        actions={loading && rows.length > 0 ? <InlineLoader label="Refreshing…" /> : undefined}
      >
        <div className="toolbar" style={{ marginBottom: 14 }}>
          <SearchInput
            className="w-full max-w-[380px]"
            value={query}
            onChange={(value) => {
              setQuery(value);
              setPage(1);
            }}
            placeholder="Search stage, tender, or reviewer"
          />
        </div>
        {error && (
          <div className="raised-box mb-4 rounded-[12px] border border-[var(--border)] bg-[var(--card)]">
            <ErrorState title="Could not load approvals" message={error} onRetry={() => void reload()} />
          </div>
        )}
        {loading && rows.length === 0 ? (
          <TableRowsSkeleton rows={6} cols={6} />
        ) : rows.length ? (
          <>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Tender</th>
                    <th>Stage</th>
                    <th>Status Change</th>
                    <th>Changed By</th>
                    <th>Remarks</th>
                    <th>Date</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((item) => (
                    <tr key={item.id}>
                      <td>
                        {item.tenderCode ? (
                          <Link className="primary-cell" href={`/tenders/${item.tenderDbId ?? item.tenderId}`}>
                            {item.tenderName ?? item.tenderCode}
                          </Link>
                        ) : (
                          "Tender removed"
                        )}
                      </td>
                      <td>{item.stage}</td>
                      <td>
                        <StatusBadge status={item.previousStatus} /> →{" "}
                        <StatusBadge status={item.newStatus} />
                      </td>
                      <td>{item.changedBy}</td>
                      <td>{item.remarks}</td>
                      <td>{dateTime(item.createdAt)}</td>
                      <td>
                        {item.tenderCode && (
                          <Link className="btn secondary sm" href={`/tenders/${item.tenderDbId ?? item.tenderId}`}>
                            Review
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pageCount > 1 && (
              <div className="table-footer">
                <span className="tabular-nums">
                  Showing {rows.length} of {total} records
                </span>
                <div className="pagination">
                  <Button
                    className="sm"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={safePage <= 1}
                  >
                    Previous
                  </Button>
                  <span className="tabular-nums font-medium">
                    Page {safePage} of {pageCount}
                  </span>
                  <Button
                    className="sm"
                    onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                    disabled={safePage >= pageCount}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        ) : (
          <EmptyState
            title={
              debouncedQuery.trim()
                ? "No approvals match your search"
                : "No approvals yet"
            }
            message={
              debouncedQuery.trim()
                ? "Try a different search term."
                : "Approval decisions on tenders will appear here."
            }
          />
        )}
      </Panel>
    </>
  );
}
