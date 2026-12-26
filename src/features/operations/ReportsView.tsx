"use client";

import { AlertTriangle, FileSpreadsheet, Search, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, DatePicker, ErrorState, PageHeader, Panel, Select, StatCard } from "@/components/common";
import { InlineLoader, TableRowsSkeleton } from "@/components/loading/Skeletons";
import { apiGet } from "@/lib/api/client";
import type { Tender } from "@/types/domain";
import { downloadXlsx } from "@/utils/export";
import { currency, date } from "@/utils/format";

const PAGE_SIZE = 25;

export function ReportsView() {
  const [report, setReport] = useState<Tender[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [byDepartment, setByDepartment] = useState<
    Array<{ department: string; count: number; value: number }>
  >([]);
  const [summary, setSummary] = useState({
    matched: 0,
    totalAmount: 0,
    approved: 0,
    pending: 0,
  });
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [department, setDepartment] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiGet<{
        items: Tender[];
        summary: { matched: number; totalAmount: number; approved: number; pending: number };
        byDepartment: Array<{ department: string; count: number; value: number }>;
        departments: string[];
        statuses: string[];
        truncated?: boolean;
      }>("/api/reports", {
        department: department || undefined,
        status: status || undefined,
        from: from || undefined,
        to: to || undefined,
      });
      setReport(res.items ?? []);
      setSummary(res.summary ?? { matched: 0, totalAmount: 0, approved: 0, pending: 0 });
      setByDepartment(res.byDepartment ?? []);
      setDepartments(res.departments ?? []);
      setStatuses(res.statuses ?? []);
      setTruncated(Boolean(res.truncated));
      setPage(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load report data.");
    } finally {
      setLoading(false);
    }
  }, [department, status, from, to]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const rows = useMemo(
    () =>
      report.map((item) => ({
        Tender: item.tenderId,
        Name: item.name,
        Department: item.department,
        Site: item.siteName,
        Amount: item.amount,
        Status: item.status,
        "Application Date": date(item.applicationDate),
      })),
    [report],
  );

  const tenders = report;

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visibleRows = useMemo(
    () => rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [rows, safePage],
  );

  return (
    <>
      <PageHeader
        title="Reports"
        description="Tender reports by department, status, and date. Export to Excel."
        actions={
          <Button
            variant="excel"
            onClick={() =>
              void downloadXlsx(rows, "tender-registration-report", {
                title: "Tender Registration Report",
                sheetName: "Report",
              })
            }
          >
            <FileSpreadsheet /> Excel
          </Button>
        }
      />
      <Panel title="Report Filters">
        <div className="filter-grid">
          <Select
            aria-label="Filter by department"
            value={department}
            onChange={setDepartment}
            options={[
              { value: "", label: "All departments" },
              ...departments.map((item) => ({ value: item, label: item })),
            ]}
          />
          <Select
            aria-label="Filter by status"
            value={status}
            onChange={setStatus}
            options={[
              { value: "", label: "All tender statuses" },
              ...statuses.map((item) => ({ value: item, label: item })),
            ]}
          />
          <DatePicker
            aria-label="From application date"
            placeholder="From date"
            value={from}
            max={to || undefined}
            onChange={setFrom}
          />
          <DatePicker
            aria-label="To application date"
            placeholder="To date"
            value={to}
            min={from || undefined}
            onChange={setTo}
          />
        </div>
      </Panel>
      <div className="stat-grid tender-report-stats">
        <StatCard
          label="Matched Tenders"
          value={summary.matched}
          note={truncated ? `Showing latest ${report.length} rows` : "Matching your filters"}
          icon={<Search size={28} />}
          tone="blue"
          loading={loading && tenders.length === 0}
        />
        <StatCard
          label="Estimated Value"
          value={currency(summary.totalAmount)}
          note="Total tender value"
          icon={<FileSpreadsheet size={28} />}
          tone="green"
          loading={loading && tenders.length === 0}
        />
        <StatCard
          label="Approved"
          value={summary.approved}
          note="Tenders approved so far"
          icon={<ShieldCheck size={28} />}
          tone="purple"
          loading={loading && tenders.length === 0}
        />
        <StatCard
          label="Pending"
          value={summary.pending}
          note="Awaiting review or action"
          icon={<AlertTriangle size={28} />}
          tone="amber"
          loading={loading && tenders.length === 0}
        />
      </div>
      <Panel
        title="Tender Registration Report"
        subtitle="Filter by department, status, and application date."
        actions={loading && tenders.length > 0 ? <InlineLoader label="Refreshing…" /> : undefined}
      >
        {error && (
          <div className="raised-box mb-4 rounded-[12px] border border-[var(--border)] bg-[var(--card)]">
            <ErrorState title="Could not load report data" message={error} onRetry={reload} />
          </div>
        )}
        {loading && tenders.length === 0 ? (
          <TableRowsSkeleton rows={6} cols={6} />
        ) : (
        <>
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                {Object.keys(
                  rows[0] ?? {
                    Tender: "",
                    Name: "",
                    Department: "",
                    Site: "",
                    Amount: "",
                    Status: "",
                    "Application Date": "",
                  },
                ).map((key) => (
                  <th key={key}>{key}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row, rowIdx) => (
                <tr key={report[(safePage - 1) * PAGE_SIZE + rowIdx]?.id ?? `${row.Tender}-${rowIdx}`}>
                  {Object.values(row).map((value, index) => (
                    <td key={index}>{typeof value === "number" ? currency(value) : value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pageCount > 1 && (
          <div className="table-footer">
            <span className="tabular-nums">
              Showing {(safePage - 1) * PAGE_SIZE + 1}–{(safePage - 1) * PAGE_SIZE + visibleRows.length} of {rows.length} records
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
        )}
      </Panel>
      {byDepartment.length > 0 && (
        <Panel title="Department Breakdown" subtitle="Number of tenders and total value per department" className="mt-5">
          <div className="space-y-3 mb-5">
            {(() => {
              const maxVal = Math.max(1, ...byDepartment.map((d) => d.value));
              return byDepartment.slice(0, 6).map((dept) => (
                <div key={dept.department} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[15px]">
                    <span className="truncate font-medium text-[var(--foreground)]">{dept.department}</span>
                    <span className="shrink-0 tabular-nums text-[var(--muted-foreground)]">
                      {dept.count} · <strong className="text-[var(--foreground)]">{currency(dept.value)}</strong>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--muted)]">
                    <div
                      className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                      style={{ width: `${Math.max(4, Math.round((dept.value / maxVal) * 100))}%` }}
                    />
                  </div>
                </div>
              ));
            })()}
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Department</th>
                  <th className="num">Tenders</th>
                  <th className="num">Total Value</th>
                </tr>
              </thead>
              <tbody>
                {byDepartment.map((dept) => (
                  <tr key={dept.department}>
                    <td className="font-medium">{dept.department}</td>
                    <td className="num">{dept.count}</td>
                    <td className="num font-medium">{currency(dept.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </>
  );
}
