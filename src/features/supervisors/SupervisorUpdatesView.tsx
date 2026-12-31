"use client";

import { FileSpreadsheet, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AppDialog,
  Button,
  ConfirmDialog,
  DatePicker,
  EmptyState,
  ErrorState,
  FormField,
  PageHeader,
  Panel,
  SearchInput,
  Select,
  StatusBadge,
} from "@/components/common";
import { InlineLoader, TableRowsSkeleton } from "@/components/loading/Skeletons";
import { useDebouncedValue, useModuleRecords } from "@/hooks/useDbQueries";
import { useAppStore } from "@/store/useAppStore";
import type { Site, Supervisor, SupervisorDailyUpdate, WorkOrder } from "@/types/domain";
import { downloadXlsx } from "@/utils/export";
import { date, generateId, recordStamp, today } from "@/utils/format";

type UpdateDraft = {
  reportDate: string;
  supervisorId: string;
  siteId: string;
  workOrderId: string;
  workCompleted: string;
  progressPercent: string;
  workersPresent: string;
  materialsUsed: string;
  issues: string;
  nextDayPlan: string;
  safetyIncidents: string;
  status: SupervisorDailyUpdate["status"];
};

const blankDraft = (): UpdateDraft => ({
  reportDate: today(),
  supervisorId: "",
  siteId: "",
  workOrderId: "",
  workCompleted: "",
  progressPercent: "",
  workersPresent: "0",
  materialsUsed: "",
  issues: "",
  nextDayPlan: "",
  safetyIncidents: "0",
  status: "On Track",
});

export function SupervisorUpdatesView() {
  const user = useAppStore((s) => s.user);
  const canWrite = user?.role !== "Viewer";
  const isAdmin = user?.role === "Administrator";
  const { data: updates, loading, error, reload } =
    useModuleRecords<SupervisorDailyUpdate>("dailyUpdates");
  const { data: sites } = useModuleRecords<Site>("sites");
  const { data: supervisors } = useModuleRecords<Supervisor>("supervisors");
  const { data: workOrders } = useModuleRecords<WorkOrder>("workOrders");
  const addRecord = useAppStore((s) => s.addRecord);
  const updateRecord = useAppStore((s) => s.updateRecord);
  const deleteRecord = useAppStore((s) => s.deleteRecord);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SupervisorDailyUpdate | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [draft, setDraft] = useState<UpdateDraft>(blankDraft);
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 200);
  const [dateFilter, setDateFilter] = useState("");
  const [siteFilter, setSiteFilter] = useState("");
  const [supervisorFilter, setSupervisorFilter] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const rows = useMemo(() => {
    const search = debouncedQuery.trim().toLowerCase();
    return [...updates]
      .filter(
        (item) =>
          (!dateFilter || item.reportDate === dateFilter) &&
          (!siteFilter || item.siteId === siteFilter) &&
          (!supervisorFilter || item.supervisorId === supervisorFilter) &&
          (!search ||
            `${item.reportId} ${item.siteName} ${item.supervisorName} ${item.workOrderNumber ?? ""} ${item.workCompleted} ${item.materialsUsed} ${item.issues} ${item.nextDayPlan}`
              .toLowerCase()
              .includes(search)),
      )
      .sort(
        (a, b) =>
          b.reportDate.localeCompare(a.reportDate) ||
          b.createdAt.localeCompare(a.createdAt) ||
          a.id.localeCompare(b.id),
      );
  }, [updates, debouncedQuery, dateFilter, siteFilter, supervisorFilter]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, dateFilter, siteFilter, supervisorFilter]);

  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const visibleRows = useMemo(
    () => rows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [rows, safePage, pageSize],
  );

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
  };

  const openNew = () => {
    setEditing(null);
    setDraft(blankDraft());
    setFormOpen(true);
  };

  const openEdit = (item: SupervisorDailyUpdate) => {
    setEditing(item);
    setDraft({
      reportDate: item.reportDate,
      supervisorId: item.supervisorId,
      siteId: item.siteId,
      workOrderId: item.workOrderId ?? "",
      workCompleted: item.workCompleted,
      progressPercent: String(item.progressPercent),
      workersPresent: String(item.workersPresent),
      materialsUsed: item.materialsUsed,
      issues: item.issues,
      nextDayPlan: item.nextDayPlan,
      safetyIncidents: String(item.safetyIncidents),
      status: item.status,
    });
    setFormOpen(true);
  };

  const saveUpdate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const supervisor = supervisors.find((item) => item.id === draft.supervisorId);
    const site = sites.find((item) => item.id === draft.siteId);
    const workOrder = workOrders.find((item) => item.id === draft.workOrderId);
    if (!supervisor || !site) {
      toast.error("Choose a valid supervisor and site.");
      return;
    }

    const stamp = recordStamp();
    const record: SupervisorDailyUpdate = {
      id: editing?.id ?? generateId(),
      createdAt: editing?.createdAt ?? stamp,
      updatedAt: stamp,
      reportId: editing?.reportId ?? `SUP-DAY-${Date.now().toString().slice(-6)}`,
      reportDate: draft.reportDate,
      supervisorId: supervisor.id,
      supervisorName: supervisor.name,
      siteId: site.id,
      siteName: site.name,
      workOrderId: workOrder?.id,
      workOrderNumber: workOrder?.workOrderNumber,
      workCompleted: draft.workCompleted.trim(),
      progressPercent: Number(draft.progressPercent),
      workersPresent: Number(draft.workersPresent),
      materialsUsed: draft.materialsUsed.trim(),
      issues: draft.issues.trim(),
      nextDayPlan: draft.nextDayPlan.trim(),
      safetyIncidents: Number(draft.safetyIncidents),
      status: draft.status,
    };

    try {
      if (editing) {
        await updateRecord(
          "dailyUpdates",
          editing.id,
          editing.revision
            ? ({ ...record, expectedRevision: editing.revision } as SupervisorDailyUpdate)
            : record,
          "Daily update edited",
          `${record.reportId} for ${record.siteName} was updated.`,
        );
        toast.success("Site report updated.");
      } else {
        await addRecord(
          "dailyUpdates",
          record,
          "Daily update submitted",
          `${record.reportId} submitted for ${record.siteName}.`,
        );
        toast.success("Site report submitted.");
      }
      setFormOpen(false);
      setEditing(null);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not save this report.",
      );
    }
  };

  const averageProgress = rows.length
    ? Math.round(
        rows.reduce((total, item) => total + item.progressPercent, 0) / rows.length,
      )
    : 0;
  const blockedCount = rows.filter((item) => item.status !== "On Track").length;
  const currentDayCount = updates.filter((item) => item.reportDate === today()).length;

  const handleExport = async () => {
    const exportRows = rows.map((item) => ({
      "Report ID": item.reportId,
      "Report Date": item.reportDate,
      Site: item.siteName,
      Supervisor: item.supervisorName,
      "Work Order": item.workOrderNumber ?? "",
      "Work Completed": item.workCompleted,
      "Progress (%)": item.progressPercent,
      "Workers Present": item.workersPresent,
      "Materials Used": item.materialsUsed,
      Issues: item.issues,
      "Next Day Plan": item.nextDayPlan,
      "Safety Incidents": item.safetyIncidents,
      Status: item.status,
    }));
    await downloadXlsx(exportRows, "daily-site-reports", {
      title: "Daily Site Reports",
      sheetName: "Reports",
    });
  };

  return (
    <>
      <PageHeader
        title="Daily Site Reports"
        description="Record what happened at each site: work done, workers present, materials used, issues, and tomorrow's plan."
        actions={
          canWrite ? (
            <div className="flex gap-2">
              <Button variant="excel" onClick={() => void handleExport()}>
                <FileSpreadsheet /> Excel
              </Button>
              <Button variant="primary" onClick={openNew}>
                <Plus /> New Report
              </Button>
            </div>
          ) : undefined
        }
      />

      {!formOpen && (
        <>
      <div className="stat-grid supervisor-stat-grid">
        <article className="stat-card">
          <div className="stat-head">Reports today</div>
          <div className="stat-value">{currentDayCount}</div>
          <div className="stat-note">Site reports submitted today</div>
        </article>
        <article className="stat-card">
          <div className="stat-head">Reports shown</div>
          <div className="stat-value">{rows.length}</div>
          <div className="stat-note">Based on the selected filters</div>
        </article>
        <article className="stat-card">
          <div className="stat-head">Average progress</div>
          <div className="stat-value">{averageProgress}%</div>
          <div className="stat-note">Reported work-order progress</div>
        </article>
        <article className="stat-card">
          <div className="stat-head">Delayed / blocked</div>
          <div className="stat-value" style={blockedCount > 0 ? { color: "var(--warning-fg)" } : undefined}>
            {blockedCount}
          </div>
          <div className="stat-note">Updates needing follow-up</div>
        </article>
      </div>

      <Panel
        title="Site Reports"
        subtitle="Review daily reports from supervisors at each site."
        actions={loading && updates.length > 0 ? <InlineLoader label="Refreshing…" /> : undefined}
      >
        <div className="filter-grid cols-4">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search reports, work, issues…"
            ariaLabel="Search daily updates"
          />
          <DatePicker
            value={dateFilter}
            onChange={setDateFilter}
            placeholder="All dates"
            aria-label="Filter by date"
          />
          <Select
            value={siteFilter}
            onChange={setSiteFilter}
            aria-label="Filter by site"
            options={[
              { value: "", label: "All sites" },
              ...sites.map((site) => ({ value: site.id, label: site.name })),
            ]}
          />
          <Select
            value={supervisorFilter}
            onChange={setSupervisorFilter}
            aria-label="Filter by supervisor"
            options={[
              { value: "", label: "All supervisors" },
              ...supervisors.map((supervisor) => ({
                value: supervisor.id,
                label: supervisor.name,
              })),
            ]}
          />
        </div>

        {error && (
          <div className="raised-box mb-4 rounded-[12px] border border-[var(--border)] bg-[var(--card)]">
            <ErrorState title="Could not load daily updates" message={error} onRetry={reload} />
          </div>
        )}
        {loading && updates.length === 0 ? (
          <TableRowsSkeleton rows={6} cols={6} />
        ) : visibleRows.length ? (
          <>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Report &amp; Date</th>
                  <th>Site &amp; Supervisor</th>
                  <th>Work Completed Today</th>
                  <th>Progress</th>
                  <th>Workers Present</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <span className="primary-cell">{item.reportId}</span>
                      <br />
                      <small>{date(item.reportDate)}</small>
                      {item.workOrderNumber && (
                        <>
                          <br />
                          <small>{item.workOrderNumber}</small>
                        </>
                      )}
                    </td>
                    <td>
                      <span className="primary-cell">{item.siteName}</span>
                      <br />
                      <small>{item.supervisorName}</small>
                    </td>
                    <td>
                      <div>{item.workCompleted}</div>
                      <details className="update-details">
                        <summary>Report details</summary>
                        <div>
                          <strong>Materials used:</strong>{" "}
                          {item.materialsUsed || "Not recorded"}
                        </div>
                        <div>
                          <strong>Issues or delays:</strong> {item.issues || "None reported"}
                        </div>
                        <div>
                          <strong>Plan for tomorrow:</strong>{" "}
                          {item.nextDayPlan || "Not recorded"}
                        </div>
                        <div>
                          <strong>Safety incidents:</strong> {item.safetyIncidents}
                        </div>
                      </details>
                    </td>
                    <td>{item.progressPercent}%</td>
                    <td>{item.workersPresent}</td>
                    <td>
                      <StatusBadge status={item.status} />
                    </td>
                    <td>
                      <div className="table-actions">
                        {canWrite && (
                          <button
                            type="button"
                            className="compact-icon edit"
                            onClick={() => openEdit(item)}
                            aria-label={`Edit ${item.reportId}`}
                            title="Edit update"
                          >
                            <Pencil size={17} />
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            className="compact-icon danger"
                            onClick={() => setDeletingId(item.id)}
                            aria-label={`Delete ${item.reportId}`}
                            title="Delete update"
                          >
                            <Trash2 size={17} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pageCount > 1 && (
            <div className="table-footer">
              <span className="tabular-nums">
                Showing {(safePage - 1) * pageSize + 1}–{(safePage - 1) * pageSize + visibleRows.length} of {rows.length} reports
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
            title={
              debouncedQuery || dateFilter || siteFilter || supervisorFilter
                ? "No reports match these filters"
                : "No site reports yet"
            }
            message={
              debouncedQuery || dateFilter || siteFilter || supervisorFilter
                ? "Try a different search term or clear the filters."
                : "Submit a site report to start tracking daily progress."
            }
            action={
              canWrite ? (
                <Button variant="primary" onClick={openNew}>
                  <Plus /> New Report
                </Button>
              ) : undefined
            }
          />
        )}
      </Panel>
        </>
      )}

      {formOpen && (
        <AppDialog
          open={formOpen}
          onOpenChange={closeForm}
          title={editing ? "Edit Site Report" : "New Site Report"}
          description="Record what happened at the site today and what needs attention tomorrow."
        >
        <form onSubmit={saveUpdate}>
          <div className="form-grid two">
            <FormField label="Report Date" required>
              <DatePicker
                required
                value={draft.reportDate}
                onChange={(value) => setDraft({ ...draft, reportDate: value })}
                aria-label="Report date"
              />
            </FormField>
            <FormField label="Supervisor" required>
              <Select
                required
                value={draft.supervisorId}
                onChange={(value) => setDraft({ ...draft, supervisorId: value })}
                placeholder="Select supervisor"
                options={supervisors.map((item) => ({
                  value: item.id,
                  label: `${item.name} — ${item.designation}`,
                }))}
              />
            </FormField>
            <FormField label="Site" required>
              <Select
                required
                value={draft.siteId}
                onChange={(value) => setDraft({ ...draft, siteId: value })}
                placeholder="Select site"
                options={sites.map((item) => ({
                  value: item.id,
                  label: item.name,
                }))}
              />
            </FormField>
            <FormField label="Work order (optional)">
              <Select
                value={draft.workOrderId}
                onChange={(value) => setDraft({ ...draft, workOrderId: value })}
                placeholder="Select work order"
                options={[
                  { value: "", label: "No work order selected" },
                  ...workOrders.map((item) => ({
                    value: item.id,
                    label: `${item.workOrderNumber} — ${item.siteName}`,
                  })),
                ]}
              />
            </FormField>
            <FormField label="Progress Completed (%)" required>
              <input
                className="input"
                type="number"
                min="0"
                max="100"
                step="1"
                required
                placeholder="0–100"
                value={draft.progressPercent}
                onChange={(event) =>
                  setDraft({ ...draft, progressPercent: event.target.value })
                }
              />
            </FormField>
            <FormField label="Workers Present" required>
              <input
                className="input"
                type="number"
                min="0"
                step="1"
                required
                placeholder="Number of workers"
                value={draft.workersPresent}
                onChange={(event) =>
                  setDraft({ ...draft, workersPresent: event.target.value })
                }
              />
            </FormField>
            <FormField label="Status" required>
              <Select
                required
                value={draft.status}
                onChange={(value) =>
                  setDraft({
                    ...draft,
                    status: value as UpdateDraft["status"],
                  })
                }
                placeholder="Select status"
                options={[
                  { value: "On Track", label: "On Track" },
                  { value: "Delayed", label: "Delayed" },
                  { value: "Blocked", label: "Blocked" },
                ]}
              />
            </FormField>
            <FormField label="Safety Incidents" required>
              <input
                className="input"
                type="number"
                min="0"
                step="1"
                required
                placeholder="Number of incidents"
                value={draft.safetyIncidents}
                onChange={(event) =>
                  setDraft({ ...draft, safetyIncidents: event.target.value })
                }
              />
            </FormField>
          </div>
          <div className="form-grid one" style={{ marginTop: 16 }}>
            <FormField label="Work Completed Today" required>
              <textarea
                className="textarea"
                required
                value={draft.workCompleted}
                onChange={(event) =>
                  setDraft({ ...draft, workCompleted: event.target.value })
                }
                placeholder="Describe tasks completed and quantities achieved"
              />
            </FormField>
            <FormField label="Materials Used">
              <textarea
                className="textarea"
                value={draft.materialsUsed}
                onChange={(event) =>
                  setDraft({ ...draft, materialsUsed: event.target.value })
                }
                placeholder="Materials and quantities used"
              />
            </FormField>
            <FormField label="Issues or Delays">
              <textarea
                className="textarea"
                value={draft.issues}
                onChange={(event) =>
                  setDraft({ ...draft, issues: event.target.value })
                }
                placeholder="Delays, dependencies, quality concerns, or other issues"
              />
            </FormField>
            <FormField label="Plan for Tomorrow">
              <textarea
                className="textarea"
                value={draft.nextDayPlan}
                onChange={(event) =>
                  setDraft({ ...draft, nextDayPlan: event.target.value })
                }
                placeholder="Planned activities and follow-ups"
              />
            </FormField>
          </div>
          <div className="action-row" style={{ marginTop: 20, justifyContent: "flex-end" }}>
            <Button type="button" variant="danger" onClick={closeForm}>
              Cancel
            </Button>
            <Button type="submit" variant="success">
              {editing ? "Save Changes" : "Save Report"}
            </Button>
          </div>
        </form>
        </AppDialog>
      )}

      <ConfirmDialog
        open={deletingId !== null}
        onOpenChange={(open) => {
          if (!open) setDeletingId(null);
        }}
        title="Delete this report?"
        description="This removes the report from the list. The deletion is recorded in the activity history."
        confirmLabel="Delete update"
        destructive
        loading={deleting}
        onConfirm={async () => {
          if (!deletingId) return;
          setDeleting(true);
          try {
            await deleteRecord(
              "dailyUpdates",
              deletingId,
              "Supervisor daily update deleted.",
            );
            toast.success("Site report deleted.");
            setDeletingId(null);
          } catch (error) {
            toast.error(
              error instanceof Error
                ? error.message
                : "Could not delete this report.",
            );
          } finally {
            setDeleting(false);
          }
        }}
      />
    </>
  );
}
