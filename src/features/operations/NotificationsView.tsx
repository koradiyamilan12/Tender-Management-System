"use client";

import { CheckCheck } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button, EmptyState, ErrorState, PageHeader, Panel, Select } from "@/components/common";
import { InlineLoader, NotificationSkeleton } from "@/components/loading/Skeletons";
import { useNotificationsData } from "@/hooks/useDbQueries";
import { useAppStore } from "@/store/useAppStore";
import { date } from "@/utils/format";

const PAGE_SIZE = 30;

export function NotificationsView() {
  const { data: notices, loading, error, reload } = useNotificationsData();
  const user = useAppStore((s) => s.user);
  // Every signed-in user may mark their own notifications read/unread.
  const canMarkRead = user !== null;
  const mark = useAppStore((s) => s.markNotification);
  const markAll = useAppStore((s) => s.markAllNotificationsRead);
  const [markingAll, setMarkingAll] = useState(false);
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(1);

  const rows = useMemo(
    () =>
      notices.filter((item) =>
        filter === "all" || filter === "unread"
          ? filter === "all" || !item.read
          : item.kind === filter,
      ),
    [notices, filter],
  );

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visibleRows = useMemo(
    () => rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [rows, safePage],
  );

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Alerts about deadlines, approvals, and payments that need your attention."
        actions={
          canMarkRead ? (
            <Button
              variant="secondary"
              loading={markingAll}
              onClick={async () => {
                setMarkingAll(true);
                try {
                  await markAll();
                  toast.success("All notifications marked as read.");
                } catch (err) {
                  toast.error(
                    err instanceof Error ? err.message : "Could not mark notifications as read.",
                  );
                } finally {
                  setMarkingAll(false);
                }
              }}
            >
              <CheckCheck /> Mark all read
            </Button>
          ) : undefined
        }
      />
      <Panel
        title="All Notifications"
        subtitle={`${rows.length} notification${rows.length === 1 ? "" : "s"}`}
        actions={loading && notices.length > 0 ? <InlineLoader label="Refreshing…" /> : undefined}
      >
        <div className="toolbar" style={{ marginBottom: 14 }}>
          <Select
            style={{ width: 200 }}
            value={filter}
            onChange={(value) => {
              setFilter(value);
              setPage(1);
            }}
            aria-label="Filter notifications"
            options={[
              { value: "all", label: "All notifications" },
              { value: "unread", label: "Unread" },
              { value: "deadline", label: "Deadlines" },
              { value: "approval", label: "Approvals" },
              { value: "payment", label: "Payments" },
              { value: "agreement", label: "Agreements" },
              { value: "work", label: "Work Orders" },
            ]}
          />
        </div>
        {error && (
          <div className="raised-box mb-4 rounded-[12px] border border-[var(--border)] bg-[var(--card)]">
            <ErrorState title="Could not load notifications" message={error} onRetry={reload} />
          </div>
        )}
        {loading && notices.length === 0 ? (
          <NotificationSkeleton rows={6} />
        ) : visibleRows.length ? (
          <>
          <ul className="activity-list">
            {visibleRows.map((item) => (
              <li key={item.id}>
                <span
                  className="activity-dot"
                  style={{ background: item.read ? "var(--neutral)" : "var(--primary)" }}
                />
                <div className="activity-copy" style={{ flex: 1 }}>
                  <Link
                    href={item.tenderId ? `/tenders/${item.tenderId}` : "/notifications"}
                    onClick={() => {
                      if (canMarkRead && !item.read) {
                        void mark(item.id, true).catch(() => {});
                      }
                    }}
                  >
                    <strong>{item.title}</strong>
                  </Link>
                  <span>{item.message}</span>
                  <span>
                    {item.dueDate ? `Due: ${date(item.dueDate)} · ` : ""}
                    {item.read ? "Read" : "Unread"}
                  </span>
                </div>
                {canMarkRead && !item.read && (
                  <Button
                    size="sm"
                    onClick={() => {
                      void mark(item.id, true).catch((err) => {
                        toast.error(
                          err instanceof Error ? err.message : "Could not update notification.",
                        );
                      });
                    }}
                  >
                    Mark read
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {pageCount > 1 && (
            <div className="table-footer">
              <span className="tabular-nums">
                Showing {(safePage - 1) * PAGE_SIZE + 1}–{(safePage - 1) * PAGE_SIZE + visibleRows.length} of {rows.length}
              </span>
              <div className="pagination">
                <Button className="sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={safePage <= 1}>
                  Previous
                </Button>
                <span className="tabular-nums font-medium">Page {safePage} of {pageCount}</span>
                <Button className="sm" onClick={() => setPage((p) => Math.min(pageCount, p + 1))} disabled={safePage >= pageCount}>
                  Next
                </Button>
              </div>
            </div>
          )}
          </>
        ) : (
          <EmptyState
            title="No notifications"
            message="You're all caught up for the selected filter."
          />
        )}
      </Panel>
    </>
  );
}
