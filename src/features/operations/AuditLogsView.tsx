"use client";

import { useState } from "react";
import {
  AccessDeniedState,
  Button,
  EmptyState,
  ErrorState,
  PageHeader,
  Panel,
  SearchInput,
} from "@/components/common";
import { InlineLoader, TableRowsSkeleton } from "@/components/loading/Skeletons";
import { useAuditLogsPage, useDebouncedValue } from "@/hooks/useDbQueries";
import { useAppStore } from "@/store/useAppStore";
import { dateTime } from "@/utils/format";

const PAGE_SIZE = 30;

export function AuditLogsView() {
  const user = useAppStore((s) => s.user);
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 200);
  const [page, setPage] = useState(1);

  const { data, loading, error, reload } = useAuditLogsPage({
    page,
    pageSize: PAGE_SIZE,
    search: debouncedQuery,
  });

  if (user && user.role !== "Administrator") {
    return (
      <>
        <PageHeader title="Activity History" description="Administrator access required." />
        <Panel>
          <AccessDeniedState
            title="Administrators only"
            message="Only administrators can view the activity history."
          />
        </Panel>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Activity History"
        description="A permanent record of who changed what and when."
      />
      <Panel
        title="Audit History"
        subtitle={
          loading && data.items.length === 0
            ? "Loading entries…"
            : `${data.total} entr${data.total === 1 ? "y" : "ies"}`
        }
        actions={loading && data.items.length > 0 ? <InlineLoader label="Refreshing…" /> : undefined}
      >
        <SearchInput
          className="mb-3.5 w-full max-w-[390px]"
          placeholder="Search action, module, or user"
          value={query}
          onChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
        />
        {error && (
          <div className="raised-box mb-4 rounded-[12px] border border-[var(--border)] bg-[var(--card)]">
            <ErrorState title="Could not load activity history" message={error} onRetry={reload} />
          </div>
        )}
        {loading && data.items.length === 0 ? (
          <TableRowsSkeleton rows={7} cols={5} />
        ) : data.items.length ? (
          <>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Action</th>
                    <th>Module</th>
                    <th>Description</th>
                    <th>User</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item) => (
                    <tr key={item.id}>
                      <td>{dateTime(item.createdAt)}</td>
                      <td>
                        <span className="primary-cell">{item.action}</span>
                      </td>
                      <td>{item.module}</td>
                      <td>
                        <div>{item.description}</div>
                        {item.changedFields && item.changedFields.length > 0 && (
                          <div className="small muted">
                            Changed: {item.changedFields.map((c) => c.field).join(", ")}
                          </div>
                        )}
                      </td>
                      <td>{item.user}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {data.pageCount > 1 && (
              <div className="table-footer">
                <span className="tabular-nums">
                  Showing {(data.page - 1) * data.pageSize + 1}–
                  {(data.page - 1) * data.pageSize + data.items.length} of {data.total} entries
                </span>
                <div className="pagination">
                  <Button
                    className="sm"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={data.page <= 1}
                  >
                    Previous
                  </Button>
                  <span className="tabular-nums font-medium">
                    Page {data.page} of {data.pageCount}
                  </span>
                  <Button
                    className="sm"
                    onClick={() => setPage((p) => Math.min(data.pageCount, p + 1))}
                    disabled={data.page >= data.pageCount}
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
                ? "No activity matches your search"
                : "No activity recorded yet"
            }
            message={
              debouncedQuery.trim()
                ? "Try a different search term."
                : "Changes made in TenderFlow will appear here."
            }
          />
        )}
      </Panel>
    </>
  );
}
