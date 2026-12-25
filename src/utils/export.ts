import type { Alignment, Borders, Fill, Font } from "exceljs";
import type { Tender } from "@/types/domain";
import { currency, date, slug } from "./format";

export const XLSX_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * Trigger a browser download without bundling `file-saver`.
 * Safely revokes the temporary object URL after the click has been dispatched.
 */
export function saveBlob(blob: Blob, filename: string): void {
  if (typeof window === "undefined") return;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      /* Ignore */
    }
  }, 1500);
}

type ExcelJSModule = typeof import("exceljs");

/**
 * Lazily loads `exceljs` only when the user explicitly requests an Excel export.
 * The package is CommonJS, so the real module lives on `default` in ESM bundles.
 */
async function loadExcelJS(): Promise<ExcelJSModule> {
  const mod = (await import("exceljs")) as unknown as {
    default?: ExcelJSModule;
  } & ExcelJSModule;
  return mod.default ?? mod;
}

const NAVY_DARK = "FF0F2740";
const NAVY = "FF1F3864";
const HEADER_FONT = "FFFFFFFF";
const ALT_ROW = "FFF3F7FB";
const BORDER_COLOR = "FFD5DEE9";
const MUTED_TEXT = "FF5B6B7F";
const AMBER_BG = "FFFFF3CD";
const AMBER_TEXT = "FF7A5C00";

const headerFill: Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: NAVY },
};

const altRowFill: Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: ALT_ROW },
};

const headerFont: Partial<Font> = {
  name: "Calibri",
  size: 11,
  bold: true,
  color: { argb: HEADER_FONT },
};

const headerAlignment: Partial<Alignment> = {
  vertical: "middle",
  horizontal: "center",
  wrapText: true,
};

const cellBorder: Partial<Borders> = {
  top: { style: "thin", color: { argb: BORDER_COLOR } },
  left: { style: "thin", color: { argb: BORDER_COLOR } },
  bottom: { style: "thin", color: { argb: BORDER_COLOR } },
  right: { style: "thin", color: { argb: BORDER_COLOR } },
};

const cellAlignment: Partial<Alignment> = { vertical: "middle" };

const solidFill = (argb: string): Fill => ({
  type: "pattern",
  pattern: "solid",
  fgColor: { argb },
});

const toCellValue = (value: unknown): string | number | boolean => {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return JSON.stringify(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return String(value);
};

const isNumericColumn = <T extends Record<string, unknown>>(
  rows: T[],
  key: string,
): boolean => {
  const values = rows
    .map((row) => row[key])
    .filter((v) => v !== null && v !== undefined && v !== "");
  return (
    values.length > 0 &&
    values.every((v) => typeof v === "number" && Number.isFinite(v))
  );
};

const numericFormatFor = <T extends Record<string, unknown>>(
  rows: T[],
  key: string,
): string => {
  const allIntegers = rows.every((row) => {
    const v = row[key];
    return typeof v !== "number" || Number.isInteger(v);
  });
  return allIntegers ? "#,##0" : "#,##0.00";
};

export interface XlsxExportOptions {
  title?: string;
  sheetName?: string;
  subtitle?: string;
}

/**
 * Builds a professionally formatted `.xlsx` workbook (styled header, borders,
 * alternating rows, frozen panes, auto-filter, sized columns) and downloads it.
 */
export async function downloadXlsx<T extends Record<string, unknown>>(
  rows: T[],
  filename: string,
  options: XlsxExportOptions = {},
): Promise<void> {
  const ExcelJS = await loadExcelJS();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "TenderFlow";
  workbook.created = new Date();

  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const colCount = Math.max(keys.length, 1);
  const hasTitle = Boolean(options.title);
  const headerRowNumber = hasTitle ? 3 : 1;

  const sheet = workbook.addWorksheet(
    (options.sheetName ?? "Records").replace(/[\\/*?:[\]]/g, " ").slice(0, 31) ||
      "Records",
    { views: [{ state: "frozen", ySplit: headerRowNumber }] },
  );

  let nextRow = 1;
  if (options.title) {
    const titleRow = sheet.getRow(nextRow++);
    titleRow.height = 30;
    const titleCell = titleRow.getCell(1);
    titleCell.value = options.title;
    titleCell.font = {
      name: "Calibri",
      size: 15,
      bold: true,
      color: { argb: HEADER_FONT },
    };
    titleCell.fill = solidFill(NAVY_DARK);
    titleCell.alignment = { vertical: "middle", indent: 1 };
    sheet.mergeCells(titleRow.number, 1, titleRow.number, colCount);

    const subtitleRow = sheet.getRow(nextRow++);
    subtitleRow.height = 18;
    const subtitleCell = subtitleRow.getCell(1);
    subtitleCell.value =
      options.subtitle ??
      `Generated on ${new Date().toLocaleString("en-IN")} · ${rows.length} record${rows.length === 1 ? "" : "s"}`;
    subtitleCell.font = {
      name: "Calibri",
      size: 10,
      italic: true,
      color: { argb: MUTED_TEXT },
    };
    subtitleCell.alignment = { vertical: "middle", indent: 1 };
    sheet.mergeCells(subtitleRow.number, 1, subtitleRow.number, colCount);
  }

  const headerRow = sheet.getRow(nextRow++);
  headerRow.height = 24;
  if (keys.length === 0) {
    const cell = headerRow.getCell(1);
    cell.value = "No records to export";
    cell.font = { name: "Calibri", size: 11, italic: true, color: { argb: MUTED_TEXT } };
  } else {
    keys.forEach((key, index) => {
      const cell = headerRow.getCell(index + 1);
      cell.value = key;
      cell.font = headerFont;
      cell.fill = headerFill;
      cell.border = cellBorder;
      cell.alignment = headerAlignment;
    });
  }

  const numericColumns = new Set(
    keys
      .map((key, index) => ({ key, index: index + 1 }))
      .filter(({ key }) => isNumericColumn(rows, key))
      .map(({ index }) => index),
  );
  const numberFormats = new Map(
    keys.map((key, index) => [index + 1, numericFormatFor(rows, key)]),
  );

  rows.forEach((row, rowIndex) => {
    const excelRow = sheet.addRow(keys.map((key) => toCellValue(row[key])));
    excelRow.height = 20;
    excelRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.border = cellBorder;
      cell.alignment = {
        ...cellAlignment,
        horizontal: numericColumns.has(colNumber) ? "right" : "left",
      };
      if (rowIndex % 2 === 1) cell.fill = altRowFill;
      if (numericColumns.has(colNumber) && typeof cell.value === "number") {
        cell.numFmt = numberFormats.get(colNumber) ?? "General";
      }
    });
  });

  keys.forEach((key, index) => {
    let width = String(key).length;
    for (const row of rows.slice(0, 200)) {
      const value = toCellValue(row[key]);
      width = Math.max(width, String(value).length);
    }
    sheet.getColumn(index + 1).width = Math.min(50, Math.max(10, Math.ceil(width * 1.1)));
  });

  if (keys.length > 0) {
    sheet.autoFilter = {
      from: { row: headerRowNumber, column: 1 },
      to: { row: sheet.rowCount, column: colCount },
    };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  saveBlob(
    new Blob([buffer as ArrayBuffer], { type: XLSX_MIME }),
    `${filename}.xlsx`,
  );
}

export type TemplateType =
  | "Tender Application Document"
  | "Fee / EMD Payment Receipt"
  | "Tender Approval Letter"
  | "SD Agreement"
  | "Work Order"
  | "Work Completion Certificate"
  | "Site Inspection Report"
  | "General Tender Information Report";

export const templateTypes: TemplateType[] = [
  "Tender Application Document",
  "Fee / EMD Payment Receipt",
  "Tender Approval Letter",
  "SD Agreement",
  "Work Order",
  "Work Completion Certificate",
  "Site Inspection Report",
  "General Tender Information Report",
];

export function buildDocumentText(
  tender: Tender,
  type: TemplateType,
  additionalNotes = "",
): string[] {
  return [
    "GOVERNMENT TENDER & SITE SUPERVISION MANAGEMENT SYSTEM",
    `DRAFT / DEMO — ${type.toUpperCase()}`,
    "This document is generated for demonstration only. It requires authorised review, approval, signature, and any applicable official numbering before use.",
    `Tender ID: ${tender.tenderId}`,
    `Tender Name: ${tender.name}`,
    `Department: ${tender.department}`,
    `Site: ${tender.siteName}`,
    `Site Supervisor: ${tender.supervisorName || "Not assigned"}`,
    `Tender Amount: ${currency(tender.amount)}`,
    `Application Date: ${date(tender.applicationDate)}`,
    `EMD Amount: ${currency(tender.emdAmount)}`,
    `Tender Fee: ${currency(tender.feeAmount)}`,
    `Current Stage: ${tender.workflowStage}`,
    `Current Status: ${tender.status}`,
    `Description: ${tender.description}`,
    `Additional notes: ${additionalNotes || "None"}`,
    `Generated on: ${new Date().toLocaleString("en-IN")}`,
  ];
}

/**
 * Generates a formatted `.xlsx` draft document for a tender (title banner,
 * draft notice, and a bordered field table) for the Document Center.
 */
export async function generateDocumentXlsx(
  tender: Tender,
  type: TemplateType,
  notes = "",
): Promise<{ blob: Blob; fileName: string }> {
  const ExcelJS = await loadExcelJS();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "TenderFlow";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Document", {
    views: [{ state: "frozen", ySplit: 4 }],
  });
  sheet.getColumn(1).width = 30;
  sheet.getColumn(2).width = 80;

  const titleRow = sheet.getRow(1);
  titleRow.height = 32;
  const titleCell = titleRow.getCell(1);
  titleCell.value = `TenderFlow — ${type.toUpperCase()}`;
  titleCell.font = {
    name: "Calibri",
    size: 16,
    bold: true,
    color: { argb: HEADER_FONT },
  };
  titleCell.fill = solidFill(NAVY_DARK);
  titleCell.alignment = { vertical: "middle", indent: 1 };
  sheet.mergeCells(1, 1, 1, 2);

  const noticeRow = sheet.getRow(2);
  noticeRow.height = 22;
  const noticeCell = noticeRow.getCell(1);
  noticeCell.value =
    "DRAFT / DEMO — This document is generated for demonstration only. It requires authorised review, approval, signature, and any applicable official numbering before use.";
  noticeCell.font = {
    name: "Calibri",
    size: 10,
    italic: true,
    color: { argb: AMBER_TEXT },
  };
  noticeCell.fill = solidFill(AMBER_BG);
  noticeCell.alignment = { vertical: "middle", wrapText: true, indent: 1 };
  sheet.mergeCells(2, 1, 2, 2);

  sheet.getRow(3).height = 8;

  const fields: Array<[string, string]> = [
    ["Tender ID", tender.tenderId],
    ["Tender Name", tender.name],
    ["Department", tender.department],
    ["Site", tender.siteName],
    ["Site Supervisor", tender.supervisorName || "Not assigned"],
    ["Tender Amount", currency(tender.amount)],
    ["Application Date", date(tender.applicationDate)],
    ["EMD Amount", currency(tender.emdAmount)],
    ["Tender Fee", currency(tender.feeAmount)],
    ["Current Stage", tender.workflowStage],
    ["Current Status", tender.status],
    ["Description", tender.description],
    ["Additional Notes", notes || "None"],
    ["Generated On", new Date().toLocaleString("en-IN")],
  ];

  const headerRow = sheet.getRow(4);
  headerRow.height = 22;
  const headers = ["Field", "Details"];
  headers.forEach((label, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = label;
    cell.font = headerFont;
    cell.fill = headerFill;
    cell.border = cellBorder;
    cell.alignment = headerAlignment;
  });

  fields.forEach(([label, value], index) => {
    const row = sheet.getRow(5 + index);
    row.height = 20;
    const labelCell = row.getCell(1);
    labelCell.value = label;
    labelCell.font = { name: "Calibri", size: 11, bold: true, color: { argb: NAVY } };
    labelCell.fill = altRowFill;
    labelCell.border = cellBorder;
    labelCell.alignment = { vertical: "middle", indent: 1 };
    const valueCell = row.getCell(2);
    valueCell.value = value;
    valueCell.font = { name: "Calibri", size: 11 };
    valueCell.border = cellBorder;
    valueCell.alignment = { vertical: "middle", wrapText: true };
  });

  const footerRow = sheet.getRow(5 + fields.length);
  footerRow.height = 18;
  const footerCell = footerRow.getCell(1);
  footerCell.value =
    "Generated by TenderFlow Document Center — draft only, not an official record.";
  footerCell.font = {
    name: "Calibri",
    size: 9,
    italic: true,
    color: { argb: MUTED_TEXT },
  };
  footerCell.alignment = { vertical: "middle", indent: 1 };
  sheet.mergeCells(footerRow.number, 1, footerRow.number, 2);

  const buffer = await workbook.xlsx.writeBuffer();
  const fileName = `${slug(type)}-${tender.tenderId.replaceAll("/", "-")}.xlsx`;
  return {
    blob: new Blob([buffer as ArrayBuffer], { type: XLSX_MIME }),
    fileName,
  };
}
