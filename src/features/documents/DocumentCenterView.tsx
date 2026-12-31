"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  Download,
  Eye,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Pencil,
  Trash2,
  Upload,
  FilePlus,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import {
  AppDialog,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormField,
  PageHeader,
  Panel,
  ProgressBar,
  SearchInput,
  Select,
  SyncStatusBadge,
} from "@/components/common";
import { InlineLoader, TableRowsSkeleton } from "@/components/loading/Skeletons";
import { RhfInput, RhfSelect, RhfTextArea } from "@/components/forms/RhfFields";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api/client";
import {
  isPreviewable,
  validateFile,
} from "@/lib/storage/file-validation";
import { useDebouncedValue, useModuleRecords } from "@/hooks/useDbQueries";
import { useAppStore } from "@/store/useAppStore";
import { usePwaStore } from "@/store/usePwaStore";
import {
  DEFAULT_MAX_UPLOAD_BYTES,
  DOCUMENT_CATEGORIES,
  type DocumentCategory,
  type ManagedDocument,
  type Tender,
} from "@/types/domain";
import { formatErrorForUser } from "@/utils/errors";
import {
  buildDocumentText,
  generateDocumentXlsx,
  saveBlob,
  templateTypes,
  XLSX_MIME,
  type TemplateType,
} from "@/utils/export";
import { date, formatBytes } from "@/utils/format";

const fileIconFor = (doc: ManagedDocument) => {
  const mime = doc.mimeType.toLowerCase();
  const name = doc.fileName.toLowerCase();
  if (mime.startsWith("image/")) return <FileImage size={20} className="shrink-0 text-[var(--approval)]" />;
  if (mime.includes("spreadsheet") || name.endsWith(".xlsx") || name.endsWith(".xls") || name.endsWith(".csv")) {
    return <FileSpreadsheet size={20} className="shrink-0 text-[var(--success)]" />;
  }
  if (mime === "application/pdf" || name.endsWith(".pdf")) {
    return <FileText size={20} className="shrink-0 text-[var(--destructive)]" />;
  }
  return <FileText size={20} className="shrink-0 text-[var(--primary)]" />;
};

export function DocumentCenterView() {
  const { data: tenders } = useModuleRecords<Tender>("tenders");
  const settings = useAppStore((s) => s.settings);
  const user = useAppStore((s) => s.user);
  const docsVersion = useAppStore((s) => s.moduleVersions.documents);
  const bumpDataVersion = useAppStore((s) => s.bumpDataVersion);

  const [documents, setDocuments] = useState<ManagedDocument[]>([]);
  const [total, setTotal] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState("");
  const debouncedFilter = useDebouncedValue(filter, 200);
  const [category, setCategory] = useState("");
  const [syncFilter, setSyncFilter] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [remove, setRemove] = useState<ManagedDocument | null>(null);
  const [renameTarget, setRenameTarget] = useState<ManagedDocument | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [renameFileName, setRenameFileName] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const registerUnsavedGuard = usePwaStore((s) => s.registerUnsavedGuard);

  useEffect(() => {
    if (uploadProgress === null) return;
    return registerUnsavedGuard();
  }, [uploadProgress, registerUnsavedGuard]);

  const [previewDoc, setPreviewDoc] = useState<ManagedDocument | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const reload = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const statusMap: Record<string, string | undefined> = {
        synced: "ready",
        pending: "pending",
        uploading: "uploading",
        failed: "failed",
      };
      const res = await apiGet<{
        items: ManagedDocument[];
        total: number;
        totalBytes: number;
        pageCount: number;
      }>(
        "/api/documents",
        {
          page,
          pageSize,
          search: debouncedFilter || undefined,
          category: category || undefined,
          uploadStatus: syncFilter ? statusMap[syncFilter] ?? syncFilter : undefined,
        },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      setDocuments(res.items ?? []);
      setTotal(res.total ?? 0);
      setTotalBytes(res.totalBytes ?? 0);
      setPageCount(res.pageCount ?? 1);
    } catch (err) {
      if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) return;
      setError(err instanceof Error ? err.message : "Failed to load documents.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [page, pageSize, debouncedFilter, category, syncFilter]);

  useEffect(() => {
    void reload();
    return () => {
      abortRef.current?.abort();
    };
  }, [reload, docsVersion]);

  const closePreview = () => {
    setPreviewUrl(null);
    setPreviewText(null);
    setPreviewDoc(null);
  };

  useEffect(() => {
    setPage(1);
  }, [debouncedFilter, category, syncFilter]);

  const safePage = Math.min(page, pageCount);
  const visibleDocuments = documents;

  const openPreview = async (doc: ManagedDocument) => {
    try {
      const fileUrl = `/api/documents/${doc.id}/file`;
      if (doc.mimeType.startsWith("text/") || doc.fileName.endsWith(".csv") || doc.fileName.endsWith(".txt")) {
        const res = await fetch(fileUrl, { credentials: "same-origin", cache: "no-store" });
        if (!res.ok) throw new Error("Unable to load file preview.");
        const text = await res.text();
        setPreviewText(text.slice(0, 100_000));
        setPreviewUrl(null);
        setPreviewDoc(doc);
        return;
      }
      if (!isPreviewable(doc.mimeType)) {
        toast("Inline preview is supported for PDF, images, CSV, and TXT. Downloading instead.");
        window.open(`${fileUrl}?download=1`, "_blank", "noopener");
        return;
      }
      setPreviewText(null);
      setPreviewUrl(fileUrl);
      setPreviewDoc(doc);
    } catch (error) {
      toast.error(formatErrorForUser(error));
    }
  };

  const download = (doc: ManagedDocument) => {
    window.open(`/api/documents/${doc.id}/file?download=1`, "_blank", "noopener");
  };

  const handleUploadNew = async (
    values: {
      tenderId: string;
      category: DocumentCategory;
      title: string;
      description: string;
    },
    file: File | null,
  ) => {
    if (!file) {
      toast.error("Choose a file to upload first.");
      return;
    }
    try {
      validateFile(file, {
        maxBytes: settings.maxUploadBytes,
        allowedExtensions: settings.allowedExtensions,
      });
      setUploadProgress(20);
      const fd = new FormData();
      fd.append("file", file);
      fd.append("tenderId", values.tenderId || "");
      fd.append("category", values.category);
      fd.append("title", values.title.trim() || file.name);
      fd.append("description", values.description || "");
      fd.append("source", "Upload");

      setUploadProgress(55);
      const res = await apiPost<{
        item: ManagedDocument;
        duplicate: { fileName: string; title: string } | null;
      }>("/api/documents/upload", fd);
      setUploadProgress(100);

      if (res.duplicate) {
        toast(`Document uploaded. An identical file "${res.duplicate.fileName}" already exists.`, {
          icon: "⚠️",
        });
      } else {
        toast.success("Document uploaded successfully.");
      }
      bumpDataVersion(["documents"]);
      setUploadOpen(false);
    } catch (error) {
      toast.error(formatErrorForUser(error));
    } finally {
      setUploadProgress(null);
    }
  };

  const handleRenameSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!renameTarget) return;
    if (!renameTitle.trim() || !renameFileName.trim()) {
      toast.error("Title and file name are required.");
      return;
    }
    try {
      await apiPatch(`/api/documents/${renameTarget.id}`, {
        title: renameTitle.trim(),
        fileName: renameFileName.trim(),
      });
      toast.success("Document renamed.");
      setRenameTarget(null);
      bumpDataVersion(["documents"]);
    } catch (error) {
      toast.error(formatErrorForUser(error));
    }
  };

  const saveGeneratedDoc = async (
    tenderId: string,
    type: TemplateType,
    blob: Blob,
    fileName: string,
    mimeType: string,
  ) => {
    const file = new File([blob], fileName, { type: mimeType });
    const categoryForType: DocumentCategory =
      type === "SD Agreement"
        ? "SD Agreements"
        : type === "Work Order"
          ? "Work Orders"
          : type === "Work Completion Certificate"
            ? "Work Completion Certificates"
            : type.includes("Payment")
              ? "Fee Receipts"
              : type.includes("Inspection")
                ? "Inspection Reports"
                : "Tender Documents";
    const fd = new FormData();
    fd.append("file", file);
    fd.append("tenderId", tenderId);
    fd.append("title", `${type} — ${fileName}`);
    fd.append("category", categoryForType);
    fd.append("description", "Generated draft document. Requires authorised review and signature.");
    fd.append("source", "Generated");
    await apiPost("/api/documents/upload", fd);
    bumpDataVersion(["documents"]);
  };

  const canMutate = user?.role !== "Viewer";
  const canDelete = user?.role === "Administrator";

  return (
    <>
      <PageHeader
        title="Document Center"
        description="Upload, preview, rename, and generate documents for tenders. Files are stored securely in private storage."
        actions={
          canMutate ? (
            <div className="flex gap-2">
              <Button variant="success" onClick={() => setGeneratorOpen(true)}>
                <FilePlus /> Generate Document
              </Button>
              <Button variant="primary" onClick={() => setUploadOpen(true)}>
                <Upload /> Upload File
              </Button>
            </div>
          ) : undefined
        }
      />

      {uploadOpen && (
        <UploadDialog
          onClose={() => setUploadOpen(false)}
          progress={uploadProgress}
          maxBytes={settings.maxUploadBytes ?? DEFAULT_MAX_UPLOAD_BYTES}
          tenders={tenders.map((item) => ({
            id: item.id,
            label: `${item.tenderId} — ${item.name}`,
          }))}
          onUpload={handleUploadNew}
        />
      )}

      {generatorOpen && (
        <DocumentGenerator
          tenders={tenders}
          onGenerated={saveGeneratedDoc}
          open={generatorOpen}
          onOpenChange={setGeneratorOpen}
        />
      )}

      {renameTarget && (
        <AppDialog
          open={Boolean(renameTarget)}
          onOpenChange={() => setRenameTarget(null)}
          title="Rename document"
          description="Change the title shown in the list and the file name used when downloading."
        >
          <form onSubmit={handleRenameSubmit}>
            <div className="form-grid one">
              <FormField label="Document Title" required>
                <input
                  className="input"
                  placeholder="Enter document title"
                  value={renameTitle}
                  onChange={(e) => setRenameTitle(e.target.value)}
                  required
                />
              </FormField>
              <FormField label="File Name" required>
                <input
                  className="input"
                  placeholder="Enter file name"
                  value={renameFileName}
                  onChange={(e) => setRenameFileName(e.target.value)}
                  required
                />
              </FormField>
            </div>
            <div className="form-actions">
              <Button type="button" variant="danger" onClick={() => setRenameTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="success">
                Save name
              </Button>
            </div>
          </form>
        </AppDialog>
      )}

      {!uploadOpen && !generatorOpen && !renameTarget && (
        <Panel
          title="Document Register"
          subtitle={`${total} document${total === 1 ? "" : "s"} · ${formatBytes(totalBytes)} stored`}
          actions={loading && documents.length > 0 ? <InlineLoader label="Refreshing…" /> : undefined}
        >
          <div className="filter-grid cols-3">
            <SearchInput
              placeholder="Search title, Tender ID, or file name"
              value={filter}
              onChange={setFilter}
            />
            <Select
              aria-label="Filter by category"
              value={category}
              onChange={setCategory}
              options={[
                { value: "", label: "All categories" },
                ...DOCUMENT_CATEGORIES.map((item) => ({ value: item, label: item })),
              ]}
            />
            <Select
              aria-label="Filter by upload status"
              value={syncFilter}
              onChange={setSyncFilter}
              options={[
                { value: "", label: "All statuses" },
                { value: "pending", label: "Pending" },
                { value: "uploading", label: "Uploading" },
                { value: "synced", label: "Ready" },
                { value: "failed", label: "Upload failed" },
              ]}
            />
          </div>
          {error && (
            <div className="raised-box mb-4 rounded-[12px] border border-[var(--border)] bg-[var(--card)]">
              <ErrorState title="Could not load documents" message={error} onRetry={() => void reload()} />
            </div>
          )}
          {loading && documents.length === 0 ? (
            <TableRowsSkeleton rows={6} cols={5} />
          ) : visibleDocuments.length ? (
            <>
            {/* Mobile-friendly Card List */}
            <div className="space-y-3 md:hidden">
              {visibleDocuments.map((item) => (
                <article
                  key={item.id}
                  className="raised-box rounded-[12px] border border-[var(--border)] bg-[var(--background)] p-4 space-y-3"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5">{fileIconFor(item)}</span>
                    <div className="min-w-0 flex-1">
                      <h3 className="m-0 text-[15px] font-semibold text-[var(--foreground)]">
                        {item.title}
                      </h3>
                      <span className="muted small font-mono text-[14.5px] break-all">
                        {item.fileName}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[15px]">
                    <div>
                      <span className="block text-[13.5px] text-[var(--muted-foreground)]">Category</span>
                      <span>{item.category}</span>
                    </div>
                    <div>
                      <span className="block text-[13.5px] text-[var(--muted-foreground)]">Size</span>
                      <span className="tabular-nums">{formatBytes(item.size)}</span>
                    </div>
                    <div>
                      <span className="block text-[13.5px] text-[var(--muted-foreground)]">Status</span>
                      <SyncStatusBadge
                        status={item.syncStatus}
                        missingBinary={item.storageState === "missing-binary" && !item.attachmentKey}
                      />
                    </div>
                    <div>
                      <span className="block text-[13.5px] text-[var(--muted-foreground)]">Created</span>
                      <span className="tabular-nums">{date(item.createdAt)}</span>
                    </div>
                  </div>
                  {item.uploadError && (
                    <div className="small" style={{ color: "var(--danger-fg)" }}>
                      {item.uploadError}
                    </div>
                  )}
                  <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] pt-2.5">
                    <button
                      type="button"
                      className="compact-icon view"
                      title="Preview document"
                      aria-label={`Preview ${item.title}`}
                      onClick={() => void openPreview(item)}
                    >
                      <Eye size={18} />
                    </button>
                    <button
                      type="button"
                      className="compact-icon download"
                      title="Download document"
                      aria-label={`Download ${item.title}`}
                      onClick={() => download(item)}
                    >
                      <Download size={18} />
                    </button>
                    {canMutate && (
                      <button
                        type="button"
                        className="compact-icon edit"
                        title="Rename document"
                        aria-label={`Rename ${item.title}`}
                        onClick={() => {
                          setRenameTarget(item);
                          setRenameTitle(item.title);
                          setRenameFileName(item.fileName);
                        }}
                      >
                        <Pencil size={18} />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        className="compact-icon danger"
                        title="Delete document"
                        aria-label={`Delete ${item.title}`}
                        onClick={() => setRemove(item)}
                      >
                        <Trash2 size={18} />
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>

            {/* Desktop Data Table */}
            <div className="data-table-wrap hidden md:block">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Category</th>
                    <th>Size</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleDocuments.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="flex items-start gap-2.5">
                          <span className="mt-0.5">{fileIconFor(item)}</span>
                          <div className="min-w-0">
                            <span className="primary-cell">{item.title}</span>
                            <br />
                            <span className="muted small font-mono text-[14.5px]">{item.fileName}</span>
                          </div>
                        </div>
                      </td>
                      <td>{item.category}</td>
                      <td>{formatBytes(item.size)}</td>
                      <td>
                        <SyncStatusBadge
                          status={item.syncStatus}
                          missingBinary={item.storageState === "missing-binary" && !item.attachmentKey}
                        />
                        {item.uploadError && (
                          <div className="small" style={{ color: "var(--danger-fg)", marginTop: 4 }}>
                            {item.uploadError}
                          </div>
                        )}
                      </td>
                      <td>{date(item.createdAt)}</td>
                      <td>
                        <div className="table-actions">
                          <button
                            type="button"
                            className="compact-icon view"
                            title="Preview document"
                            aria-label={`Preview ${item.title}`}
                            onClick={() => void openPreview(item)}
                          >
                            <Eye size={18} />
                          </button>
                          <button
                            type="button"
                            className="compact-icon download"
                            title="Download document"
                            aria-label={`Download ${item.title}`}
                            onClick={() => download(item)}
                          >
                            <Download size={18} />
                          </button>
                          {canMutate && (
                            <button
                              type="button"
                              className="compact-icon edit"
                              title="Rename document"
                              aria-label={`Rename ${item.title}`}
                              onClick={() => {
                                setRenameTarget(item);
                                setRenameTitle(item.title);
                                setRenameFileName(item.fileName);
                              }}
                            >
                              <Pencil size={18} />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              className="compact-icon danger"
                              title="Delete document"
                              aria-label={`Delete ${item.title}`}
                              onClick={() => setRemove(item)}
                            >
                              <Trash2 size={18} />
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
                  Showing {(safePage - 1) * pageSize + 1}–{(safePage - 1) * pageSize + visibleDocuments.length} of {total} documents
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
                debouncedFilter || category || syncFilter
                  ? "No documents match these filters"
                  : "No documents yet"
              }
              message={
                debouncedFilter || category || syncFilter
                  ? "Try a different search term or clear the filters."
                  : canMutate
                    ? "Generate a draft document or upload a file to get started."
                    : "Documents uploaded by your team will appear here."
              }
            />
          )}
        </Panel>
      )}

      <AppDialog
        open={Boolean(previewDoc)}
        onOpenChange={(open) => {
          if (!open) closePreview();
        }}
        title={previewDoc?.title ?? "Document Preview"}
        description={previewDoc ? `${previewDoc.fileName} · ${formatBytes(previewDoc.size)} · ${previewDoc.mimeType}` : undefined}
        wide
        footer={
          previewDoc && (
            <>
              <Button onClick={closePreview}>Close</Button>
              <Button variant="primary" onClick={() => void download(previewDoc)}>
                <Download size={18} /> Download
              </Button>
            </>
          )
        }
      >
        {previewText !== null ? (
          <pre className="doc-preview-text">{previewText}</pre>
        ) : previewUrl && previewDoc?.mimeType.startsWith("image/") ? (
          <img className="doc-preview-image" src={previewUrl} alt={previewDoc.title} loading="lazy" />
        ) : previewUrl ? (
          <iframe className="doc-preview-frame" src={previewUrl} title={previewDoc?.title ?? "Preview"} />
        ) : null}
      </AppDialog>

      <ConfirmDialog
        open={Boolean(remove)}
        onOpenChange={(open) => {
          if (!open) setRemove(null);
        }}
        title="Delete document?"
        description={`This permanently deletes "${remove?.title ?? "this document"}" and its file. This cannot be undone.`}
        destructive
        confirmLabel="Delete document"
        onConfirm={() => {
          if (remove) {
            void apiDelete(`/api/documents/${remove.id}`)
              .then(() => {
                toast.success("Document deleted.");
                bumpDataVersion(["documents"]);
              })
              .catch((err) => toast.error(formatErrorForUser(err)));
            setRemove(null);
          }
        }}
      />
    </>
  );
}

const generatorSchema = z.object({
  tenderId: z.string().min(1, "Select a tender"),
  type: z.enum([
    "Tender Application Document",
    "Fee / EMD Payment Receipt",
    "Tender Approval Letter",
    "SD Agreement",
    "Work Order",
    "Work Completion Certificate",
    "Site Inspection Report",
    "General Tender Information Report",
  ]),
  notes: z.string().optional(),
});

function DocumentGenerator({
  tenders,
  onGenerated,
  open,
  onOpenChange,
}: {
  tenders: Tender[];
  onGenerated: (
    tenderId: string,
    type: TemplateType,
    blob: Blob,
    fileName: string,
    mimeType: string,
  ) => Promise<void>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [preview, setPreview] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const methods = useForm<{ tenderId: string; type: TemplateType; notes?: string }>({
    resolver: zodResolver(generatorSchema),
    defaultValues: {
      tenderId: tenders[0]?.id ?? "",
      type: "Tender Application Document",
      notes: "",
    },
  });

  useEffect(() => {
    if (!methods.getValues("tenderId") && tenders.length > 0) {
      methods.setValue("tenderId", tenders[0].id);
    }
  }, [methods, tenders]);

  const handleGenerate = async (values: {
    tenderId: string;
    type: TemplateType;
    notes?: string;
  }) => {
    const tender = tenders.find((item) => item.id === values.tenderId);
    if (!tender) {
      toast.error("Selected tender is unavailable.");
      return;
    }
    setBusy(true);
    try {
      const { blob, fileName } = await generateDocumentXlsx(
        tender,
        values.type,
        values.notes,
      );
      saveBlob(blob, fileName);
      await onGenerated(tender.id, values.type, blob, fileName, XLSX_MIME);
      toast.success("Draft Excel document generated and saved to the Document Center.");
      onOpenChange(false);
    } catch (err) {
      toast.error(formatErrorForUser(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Generate Draft Document"
      description="Creates a formatted Excel draft and saves it here. Drafts still need review and signatures before use."
    >
      <FormProvider {...methods}>
        <form onSubmit={methods.handleSubmit((vals) => void handleGenerate(vals))} noValidate>
          <div className="form-grid one">
            <RhfSelect
              name="tenderId"
              label="Tender"
              required
              options={tenders.map((item) => ({
                value: item.id,
                label: `${item.tenderId} — ${item.name}`,
              }))}
            />
            <RhfSelect
              name="type"
              label="Document Type"
              required
              options={templateTypes.map((item) => ({ value: item, label: item }))}
            />
            <RhfTextArea
              name="notes"
              label="Additional Notes"
              placeholder="Add a note to include in the generated document…"
            />
          </div>
          <div className="action-row" style={{ marginTop: 14 }}>
            <Button
              type="button"
              onClick={() => {
                const values = methods.getValues();
                const tender = tenders.find((item) => item.id === values.tenderId);
                if (!tender) return;
                setPreview(buildDocumentText(tender, values.type, values.notes));
              }}
            >
              <FolderOpen size={18} /> Preview
            </Button>
            <Button type="submit" variant="excel" disabled={busy}>
              <FileSpreadsheet size={18} /> Generate Excel
            </Button>
          </div>
          {preview.length > 0 && (
            <div className="notice" style={{ marginTop: 14, whiteSpace: "pre-line" }}>
              {preview.join("\n")}
            </div>
          )}
        </form>
      </FormProvider>
    </AppDialog>
  );
}

const uploadSchema = z.object({
  tenderId: z.string().optional(),
  category: z.enum([
    "Tender Documents",
    "Application Forms",
    "Fee Receipts",
    "EMD Receipts",
    "Approval Letters",
    "SD Agreements",
    "Work Orders",
    "Work Completion Certificates",
    "Site Photographs",
    "Inspection Reports",
    "Other Documents",
  ]),
  title: z.string().max(120, "Keep the title under 120 characters").optional(),
  description: z.string().optional(),
});

function UploadDialog({
  onClose,
  progress,
  maxBytes,
  tenders,
  onUpload,
}: {
  onClose: () => void;
  progress: number | null;
  maxBytes: number;
  tenders: Array<{ id: string; label: string }>;
  onUpload: (
    values: {
      tenderId: string;
      category: DocumentCategory;
      title: string;
      description: string;
    },
    file: File | null,
  ) => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const methods = useForm<z.infer<typeof uploadSchema>>({
    resolver: zodResolver(uploadSchema),
    defaultValues: {
      tenderId: "",
      category: "Tender Documents",
      title: "",
      description: "",
    },
  });

  return (
    <Panel
      title="Upload Document"
      subtitle="Choose a file to attach to a tender. Accepted types are listed below."
    >
      <FormProvider {...methods}>
        <form
          onSubmit={methods.handleSubmit((values) =>
            void onUpload(
              {
                tenderId: values.tenderId ?? "",
                category: values.category,
                title: values.title ?? "",
                description: values.description ?? "",
              },
              file,
            ),
          )}
          noValidate
        >
          <div className="form-grid one">
            <RhfSelect
              name="tenderId"
              label="Link to Tender (optional)"
              options={tenders.map((item) => ({ value: item.id, label: item.label }))}
            />
            <RhfSelect
              name="category"
              label="Document Category"
              required
              options={DOCUMENT_CATEGORIES.map((item) => ({ value: item, label: item }))}
            />
            <RhfInput
              name="title"
              label="Document Title"
              placeholder="Defaults to the uploaded file name"
            />
            <div className="field">
              <span className="block mb-1.5 text-[length:var(--text-label)] font-medium text-[var(--foreground)]">
                File <span className="required">*</span>
              </span>
              <label
                className={`tf-dropzone ${dragging ? "dragging" : ""}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const dropped = e.dataTransfer.files?.[0] ?? null;
                  if (dropped) setFile(dropped);
                }}
              >
                <Upload size={24} className="text-[var(--primary)]" />
                <span className="text-[15px] font-medium text-[var(--foreground)]">
                  {file ? file.name : "Drag & drop a file here, or click to browse"}
                </span>
                <span className="text-[14.5px] text-[var(--muted-foreground)]">
                  {file
                    ? `${formatBytes(file.size)} · ${file.type || "auto-detected"}`
                    : `PDF, DOC, DOCX, XLS, XLSX, CSV, JPG, PNG, WebP, TXT · up to ${formatBytes(maxBytes)}`}
                </span>
                <input
                  type="file"
                  className="sr-only"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.jpg,.jpeg,.png,.webp,.txt"
                  onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)}
                />
              </label>
            </div>
            <RhfTextArea name="description" label="Document Notes" />
            {progress !== null && (
              <ProgressBar value={progress} label="Uploading document…" />
            )}
          </div>
          <div className="form-actions">
            <Button type="button" variant="danger" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={progress !== null}>
              <Upload /> Upload document
            </Button>
          </div>
        </form>
      </FormProvider>
    </Panel>
  );
}
