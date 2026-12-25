"use client";

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import {
  ChevronDown,
  ChevronUp,
  Eye,
  FileSpreadsheet,
  Pencil,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FilterChip,
  IconButton,
  PageHeader,
  Panel,
  SearchInput,
  StatusBadge,
} from "@/components/common";
import { InlineLoader, TableRowsSkeleton } from "@/components/loading/Skeletons";
import { useDebouncedValue } from "@/hooks/useDbQueries";
import { apiGet } from "@/lib/api/client";
import { useAppStore } from "@/store/useAppStore";
import type { Tender } from "@/types/domain";
import { downloadXlsx } from "@/utils/export";
import { currency, date } from "@/utils/format";

const columnLabels: Record<string, string> = {
  tenderId: "Tender ID",
  name: "Tender Name",
  department: "Department",
  amount: "Tender Value",
  submissionDeadline: "Submission Date",
  workflowStage: "Current Stage",
  siteName: "Site",
  supervisorName: "Supervisor",
};

const exportRows = (rows: Tender[]) =>
  rows.map((item) => ({
    "Tender ID": item.tenderId,
    "Tender Name": item.name,
    Department: item.department,
    Site: item.siteName,
    Supervisor: item.supervisorName,
    "Tender Amount": item.amount,
    "Application Date": date(item.applicationDate),
    "Submission Deadline": date(item.submissionDeadline),
    Stage: item.workflowStage,
    Status: item.status,
  }));

export function TenderListView() {
  const user = useAppStore((s) => s.user);
  const isAdmin = user?.role === "Administrator";
  const deleteRecord = useAppStore((s) => s.deleteRecord);
  const bulkDeleteRecords = useAppStore((s) => s.bulkDeleteRecords);
  const tendersVersion = useAppStore((s) => s.moduleVersions.tenders);
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialSearch = searchParams.get("search") ?? "";
  const [searchInput, setSearchInput] = useState(initialSearch);
  const debouncedSearch = useDebouncedValue(searchInput, 200);

  const [status, setStatus] = useState("");
  const [department, setDepartment] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sorting, setSorting] = useState<SortingState>([
    { id: "updatedAt", desc: true },
  ]);
  const [visibility, setVisibility] = useState<VisibilityState>({});
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [target, setTarget] = useState<Tender | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [columnMenu, setColumnMenu] = useState(false);

  const [rows, setRows] = useState<Tender[]>([]);
  const [total, setTotal] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [departments, setDepartments] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  // Sync URL search param cleanly after debounce (avoids router thrashing per keystroke)
  useEffect(() => {
    const currentParam = searchParams.get("search") ?? "";
    if (debouncedSearch === currentParam) return;
    const params = new URLSearchParams(searchParams.toString());
    if (debouncedSearch.trim()) params.set("search", debouncedSearch);
    else params.delete("search");
    const qs = params.toString();
    router.replace(qs ? `/tenders?${qs}` : "/tenders", { scroll: false });
  }, [debouncedSearch, router, searchParams]);

  // Reset to page 1 when filters/search/sorting change
  useEffect(() => {
    setPage(1);
    setRowSelection({});
  }, [debouncedSearch, status, department, from, to, pageSize, sorting]);

  // Load distinct departments and current page from Cloudflare D1 API (cancels stale requests)
  const abortRef = useRef<AbortController | null>(null);
  const fetchPage = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    const sortCol = sorting[0];
    try {
      const result = await apiGet<{
        items: Tender[];
        total: number;
        page: number;
        pageSize: number;
        pageCount: number;
        departments: string[];
      }>(
        "/api/tenders",
        {
          page,
          pageSize,
          search: debouncedSearch,
          status: status || undefined,
          department: department || undefined,
          from: from || undefined,
          to: to || undefined,
          sortBy: sortCol?.id ?? "updatedAt",
          sortDir: sortCol?.desc ? "desc" : "asc",
        },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      setRows(result.items ?? []);
      setTotal(result.total ?? 0);
      setPageCount(result.pageCount ?? 1);
      if (result.departments) setDepartments(result.departments);
      if (result.page && result.page !== page) setPage(result.page);
    } catch (err) {
      if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) return;
      setError(err instanceof Error ? err.message : "Failed to load tenders.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [sorting, status, department, from, to, debouncedSearch, page, pageSize]);

  useEffect(() => {
    void fetchPage();
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchPage, tendersVersion, refreshTick]);

  const handleExport = async () => {
    try {
      const sortCol = sorting[0];
      const res = await apiGet<{ items: Tender[] }>("/api/tenders", {
        page: 1,
        pageSize: 100,
        search: debouncedSearch,
        status: status || undefined,
        department: department || undefined,
        from: from || undefined,
        to: to || undefined,
        sortBy: sortCol?.id ?? "updatedAt",
        sortDir: sortCol?.desc ? "desc" : "asc",
      });
      await downloadXlsx(exportRows(res.items), "tender-register", {
        title: "Tender Register",
        sheetName: "Tenders",
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed.");
    }
  };

  const columns = useMemo<ColumnDef<Tender>[]>(
    () => [
      {
        id: "select",
        enableHiding: false,
        enableSorting: false,
        header: ({ table }) => (
          <input
            type="checkbox"
            aria-label="Select all rows"
            checked={table.getIsAllPageRowsSelected()}
            onChange={table.getToggleAllPageRowsSelectedHandler()}
            className="h-4.5 w-4.5 accent-[var(--primary)]"
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            aria-label={`Select ${row.original.tenderId}`}
            checked={row.getIsSelected()}
            onChange={row.getToggleSelectedHandler()}
            className="h-4.5 w-4.5 accent-[var(--primary)]"
          />
        ),
      },
      {
        accessorKey: "tenderId",
        header: "Tender ID",
        cell: ({ row }) => (
          <Link
            className="primary-cell font-mono text-[15px]"
            href={`/tenders/${row.original.id}`}
          >
            {row.original.tenderId}
          </Link>
        ),
      },
      {
        accessorKey: "name",
        header: "Tender Name",
        cell: ({ row }) => (
          <span className="font-medium text-[var(--foreground)]">{row.original.name}</span>
        ),
      },
      {
        accessorKey: "department",
        header: "Department",
        cell: ({ getValue }) => (
          <span className="text-[var(--muted-foreground)]">{getValue<string>()}</span>
        ),
      },
      {
        accessorKey: "amount",
        header: () => <span className="block text-right">Tender Value</span>,
        cell: ({ getValue }) => (
          <span className="block text-right tabular-nums font-medium">
            {currency(getValue<number>())}
          </span>
        ),
      },
      {
        accessorKey: "submissionDeadline",
        header: "Submission Date",
        cell: ({ getValue }) => (
          <span className="tabular-nums text-[var(--muted-foreground)]">
            {date(getValue<string>())}
          </span>
        ),
      },
      {
        accessorKey: "workflowStage",
        header: "Current Stage",
        cell: ({ getValue }) => <StatusBadge status={getValue<string>()} />,
      },
      { accessorKey: "siteName", header: "Site" },
      { accessorKey: "supervisorName", header: "Supervisor" },
      {
        id: "actions",
        header: "Actions",
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => (
          <div className="table-actions">
            <button
              type="button"
              className="compact-icon view"
              title="View tender details"
              aria-label={`View ${row.original.tenderId}`}
              onClick={() => router.push(`/tenders/${row.original.id}`)}
            >
              <Eye size={17} />
            </button>
            {isAdmin && (
              <>
                <button
                  type="button"
                  className="compact-icon edit"
                  title="Edit tender"
                  aria-label={`Edit ${row.original.tenderId}`}
                  onClick={() => router.push(`/tenders/${row.original.id}/edit`)}
                >
                  <Pencil size={17} />
                </button>
                <button
                  type="button"
                  className="compact-icon danger"
                  title="Delete tender"
                  aria-label={`Delete ${row.original.tenderId}`}
                  onClick={() => setTarget(row.original)}
                >
                  <Trash2 size={17} />
                </button>
              </>
            )}
          </div>
        ),
      },
    ],
    [isAdmin, router],
  );

  const table = useReactTable({
    data: rows,
    columns,
    getRowId: (row) => row.id,
    state: { sorting, columnVisibility: visibility, rowSelection },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setVisibility,
    onRowSelectionChange: setRowSelection,
    enableRowSelection: true,
    manualSorting: true,
    manualPagination: true,
    pageCount,
    getCoreRowModel: getCoreRowModel(),
  });

  const selectedRows = table.getSelectedRowModel().rows.map((r) => r.original);
  const startIndex = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = (page - 1) * pageSize + rows.length;

  const activeFilters = useMemo(() => {
    const chips: Array<{ key: string; label: string; clear: () => void }> = [];
    if (searchInput.trim()) chips.push({ key: "search", label: `Search: "${searchInput.trim()}"`, clear: () => setSearchInput("") });
    if (status) chips.push({ key: "status", label: `Status: ${status}`, clear: () => setStatus("") });
    if (department) chips.push({ key: "department", label: `Dept: ${department}`, clear: () => setDepartment("") });
    if (from) chips.push({ key: "from", label: `From: ${from}`, clear: () => setFrom("") });
    if (to) chips.push({ key: "to", label: `To: ${to}`, clear: () => setTo("") });
    return chips;
  }, [searchInput, status, department, from, to]);

  const resetAllFilters = () => {
    setSearchInput("");
    setStatus("");
    setDepartment("");
    setFrom("");
    setTo("");
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Tenders"
        description="Search, filter, export, and track every tender in the register."
        actions={
          <>
            <Button onClick={() => void handleExport()}>
              <FileSpreadsheet /> Excel
            </Button>
            {isAdmin && (
              <Button variant="primary" onClick={() => router.push("/tenders/new")}>
                <Plus /> Register Tender
              </Button>
            )}
          </>
        }
      />

      <Panel
        title="Tender Register"
        subtitle={
          loading && rows.length === 0
            ? "Loading matching records…"
            : `${total} matching record${total === 1 ? "" : "s"}`
        }
        actions={
          <div className="toolbar">
            {loading && rows.length > 0 && <InlineLoader label="Refreshing…" />}
            <IconButton
              label="Refresh register"
              onClick={() => {
                setRefreshTick((t) => t + 1);
                toast.success("Tender register refreshed.");
              }}
            >
              <RefreshCw />
            </IconButton>
            <IconButton
              label="Toggle columns"
              onClick={() => setColumnMenu((prev) => !prev)}
            >
              <SlidersHorizontal />
            </IconButton>
          </div>
        }
      >
        <div className="filter-grid">
          <SearchInput
            placeholder="Search Tender ID, name, department, site…"
            value={searchInput}
            onChange={setSearchInput}
          />
          <select
            className="select"
            aria-label="Filter by status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">All statuses</option>
            {[
              "Draft",
              "Submitted",
              "Pending",
              "Under Review",
              "Approved",
              "Rejected",
              "Completed",
              "In Progress",
            ].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <select
            className="select"
            aria-label="Filter by department"
            value={department}
            onChange={(event) => setDepartment(event.target.value)}
          >
            <option value="">All departments</option>
            {departments.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          <input
            className="input"
            type="date"
            aria-label="From application date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            title="From application date"
          />
          <input
            className="input"
            type="date"
            aria-label="To application date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            title="To application date"
          />
        </div>

        {activeFilters.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {activeFilters.map((chip) => (
              <FilterChip key={chip.key} label={chip.label} onRemove={chip.clear} />
            ))}
            <Button variant="ghost" size="sm" onClick={resetAllFilters}>
              Reset filters
            </Button>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-[12px] border border-[var(--border)] bg-[var(--card)]">
            <ErrorState
              title="Could not load tenders"
              message={error}
              onRetry={() => setRefreshTick((t) => t + 1)}
            />
          </div>
        )}

        {/* Bulk actions bar */}
        {selectedRows.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[var(--primary-border)] bg-[var(--primary-soft)] px-4 py-3 text-[15.5px]">
            <span className="font-semibold text-[var(--info-fg)]">
              {selectedRows.length} tender{selectedRows.length === 1 ? "" : "s"} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                className="sm"
                onClick={() =>
                  downloadXlsx(exportRows(selectedRows), "selected-tenders", {
                    title: "Selected Tenders",
                    sheetName: "Selected Tenders",
                  })
                }
              >
                <FileSpreadsheet size={16} /> Export Excel
              </Button>
              {isAdmin && (
                <Button
                  className="sm"
                  variant="danger"
                  onClick={() => setBulkDeleteOpen(true)}
                >
                  <Trash2 size={16} /> Delete Selected
                </Button>
              )}
              <Button className="sm" variant="ghost" onClick={() => setRowSelection({})}>
                Clear
              </Button>
            </div>
          </div>
        )}

        {columnMenu && (
          <div className="mb-4 flex flex-wrap items-center gap-4 rounded-[10px] border border-[var(--border)] bg-[var(--muted)] px-4 py-3 text-[15.5px]">
            <span className="font-semibold text-[var(--foreground)]">Visible columns:</span>
            {table
              .getAllLeafColumns()
              .filter((column) => column.getCanHide())
              .map((column) => (
                <label key={column.id} className="inline-flex min-h-[32px] cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={column.getIsVisible()}
                    onChange={column.getToggleVisibilityHandler()}
                    className="h-4 w-4 accent-[var(--primary)]"
                  />
                  {columnLabels[column.id] ?? column.id}
                </label>
              ))}
          </div>
        )}

        {loading && rows.length === 0 ? (
          <TableRowsSkeleton rows={7} cols={6} />
        ) : total > 0 ? (
          <>
            {/* Mobile-friendly Card List */}
            <div className="space-y-3 md:hidden">
              {table.getRowModel().rows.map((row) => {
                const item = row.original;
                return (
                  <article
                    key={item.id}
                    className="rounded-[12px] border border-[var(--border)] bg-[var(--background)] p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          href={`/tenders/${item.id}`}
                          className="font-mono text-[15px] font-semibold text-[var(--primary-text)] hover:underline"
                        >
                          {item.tenderId}
                        </Link>
                        <h3 className="m-0 mt-1 text-[16px] font-semibold text-[var(--foreground)]">
                          {item.name}
                        </h3>
                      </div>
                      <StatusBadge status={item.workflowStage} />
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[15px]">
                      <div>
                        <span className="block text-[13.5px] text-[var(--muted-foreground)]">Department</span>
                        <span className="font-medium">{item.department}</span>
                      </div>
                      <div>
                        <span className="block text-[13.5px] text-[var(--muted-foreground)]">Tender Value</span>
                        <span className="tabular-nums font-semibold">{currency(item.amount)}</span>
                      </div>
                      <div>
                        <span className="block text-[13.5px] text-[var(--muted-foreground)]">Deadline</span>
                        <span className="tabular-nums">{date(item.submissionDeadline)}</span>
                      </div>
                      <div>
                        <span className="block text-[13.5px] text-[var(--muted-foreground)]">Supervisor</span>
                        <span>{item.supervisorName}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 border-t border-[var(--border)] pt-2.5">
                      <Button className="sm" onClick={() => router.push(`/tenders/${item.id}`)}>
                        <Eye size={16} /> View
                      </Button>
                      {isAdmin && (
                        <>
                          <Button className="sm" onClick={() => router.push(`/tenders/${item.id}/edit`)}>
                            <Pencil size={16} /> Edit
                          </Button>
                          <button
                            type="button"
                            className="compact-icon danger"
                            aria-label={`Delete ${item.tenderId}`}
                            onClick={() => setTarget(item)}
                          >
                            <Trash2 size={17} />
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop Data Table */}
            <div className="data-table-wrap hidden md:block">
              <table className="data-table">
                <thead>
                  {table.getHeaderGroups().map((headerGroup) => (
                    <tr key={headerGroup.id}>
                      {headerGroup.headers.map((header) => (
                        <th
                          key={header.id}
                          aria-sort={
                            header.column.getIsSorted() === "asc"
                              ? "ascending"
                              : header.column.getIsSorted() === "desc"
                                ? "descending"
                                : undefined
                          }
                        >
                          {header.isPlaceholder ? null : header.column.getCanSort() ? (
                            <button
                              type="button"
                              className="inline-flex items-center gap-1.5 border-0 bg-transparent p-0 text-inherit uppercase tracking-inherit"
                              aria-label={`Sort by ${columnLabels[header.column.id] ?? header.column.id}`}
                              onClick={header.column.getToggleSortingHandler()}
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              {header.column.getIsSorted() === "asc" ? (
                                <ChevronUp size={15} />
                              ) : header.column.getIsSorted() === "desc" ? (
                                <ChevronDown size={15} />
                              ) : null}
                            </button>
                          ) : (
                            flexRender(header.column.columnDef.header, header.getContext())
                          )}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody>
                  {table.getRowModel().rows.map((row) => (
                    <tr key={row.id}>
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id}>
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span className="tabular-nums">
                Showing {startIndex}–{endIndex} of {total} records
              </span>
              <div className="pagination">
                <select
                  className="select"
                  style={{ width: 112, minHeight: 36 }}
                  aria-label="Rows per page"
                  value={pageSize}
                  onChange={(event) => setPageSize(Number(event.target.value))}
                >
                  {[25, 50, 100].map((size) => (
                    <option key={size} value={size}>
                      {size} / page
                    </option>
                  ))}
                </select>
                <Button
                  className="sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                >
                  Previous
                </Button>
                <span className="tabular-nums font-medium">
                  Page {page} of {pageCount}
                </span>
                <Button
                  className="sm"
                  onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                  disabled={page >= pageCount}
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        ) : (
          <EmptyState
            title={activeFilters.length > 0 ? "No tenders match these filters" : "No tenders registered yet"}
            message={
              activeFilters.length > 0
                ? "Try a different search term or clear the filters."
                : "Register a tender to start tracking its progress."
            }
            action={
              isAdmin ? (
                <Button variant="primary" onClick={() => router.push("/tenders/new")}>
                  <Plus /> Register Tender
                </Button>
              ) : undefined
            }
          />
        )}
      </Panel>

      <ConfirmDialog
        open={Boolean(target)}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
        title="Delete tender record?"
        description={`This removes ${target?.tenderId ?? "this tender"} from the tender register. Its history and linked records are kept.`}
        confirmLabel="Delete tender"
        destructive
        loading={deleting}
        onConfirm={async () => {
          if (!target) return;
          setDeleting(true);
          try {
            await deleteRecord(
              "tenders",
              target.id,
              `${target.tenderId} was deleted from the tender register.`,
            );
            toast.success("Tender deleted successfully.");
            setTarget(null);
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Delete failed.");
          } finally {
            setDeleting(false);
          }
        }}
      />

      <ConfirmDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title={`Delete ${selectedRows.length} selected tender(s)?`}
        description="Selected tenders will be removed from the register. Their history and linked records are kept."
        confirmLabel="Delete selected"
        destructive
        loading={bulkDeleting}
        onConfirm={async () => {
          setBulkDeleting(true);
          try {
            const ids = selectedRows.map((r) => r.id);
            const count = await bulkDeleteRecords("tenders", ids);
            setRowSelection({});
            setBulkDeleteOpen(false);
            toast.success(`Deleted ${count} tender(s).`);
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Bulk delete failed.");
          } finally {
            setBulkDeleting(false);
          }
        }}
      />
    </div>
  );
}
