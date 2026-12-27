import { z } from "zod";
import { DOCUMENT_CATEGORIES, workflowOrder } from "@/types/domain";

export const roleSchema = z.enum(["Administrator", "Supervisor", "Viewer"]);

export const recordStatusSchema = z.enum([
  "Not Started",
  "Draft",
  "Pending",
  "Under Review",
  "Approved",
  "Rejected",
  "Completed",
  "On Hold",
  "Submitted",
  "In Progress",
  "Assigned",
  "Cancelled",
]);

export const workflowStageSchema = z.enum(
  workflowOrder as [
    "Draft",
    "Submitted",
    "Fee / EMD Verification",
    "Tender Approval",
    "SD Agreement",
    "Work Order",
    "Work Execution",
    "Work Completion",
    "Closed",
  ],
);

export const documentCategorySchema = z.enum(
  DOCUMENT_CATEGORIES as [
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
  ],
);

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(200),
  password: z.string().min(1, "Password is required").max(200),
  remember: z.boolean().optional().default(false),
});

export const createUserSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  email: z.string().trim().email("Enter a valid email address").max(200),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(200)
    .regex(/[A-Za-z]/, "Password must contain a letter")
    .regex(/\d/, "Password must contain a number"),
  role: roleSchema,
  supervisorId: z.string().trim().optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  role: roleSchema.optional(),
  isActive: z.boolean().optional(),
  supervisorId: z.string().trim().optional().nullable(),
  password: z
    .string()
    .min(8)
    .max(200)
    .regex(/[A-Za-z]/)
    .regex(/\d/)
    .optional(),
});

export const tenderInputSchema = z
  .object({
    tenderId: z.string().trim().min(1, "Tender ID is required").max(80),
    tenderNumber: z.string().trim().max(80).optional(),
    name: z.string().trim().min(1, "Tender name is required").max(240),
    referenceNumber: z.string().trim().max(120).optional().default(""),
    department: z.string().trim().min(1, "Department is required").max(160),
    organization: z.string().trim().max(200).optional().default(""),
    category: z.string().trim().min(1, "Category is required").max(120),
    tenderType: z.string().trim().max(80).optional().default("Open Tender"),
    description: z.string().max(4000).optional().default(""),
    applicationDate: z.string().min(1, "Application date is required").max(20),
    submissionDeadline: z.string().min(1, "Submission deadline is required").max(20),
    openingDate: z.string().max(20).optional().default(""),
    amount: z.number().finite().positive("Amount must be greater than zero"),
    emdAmount: z.number().finite().min(0, "EMD must not be negative").default(0),
    feeAmount: z.number().finite().min(0, "Fee must not be negative").default(0),
    securityDeposit: z.number().finite().min(0).optional(),
    validityDays: z.number().int().min(1).max(3650).optional().default(120),
    paymentMode: z.string().trim().max(60).optional().default("NEFT"),
    financialRemarks: z.string().max(2000).optional().default(""),
    siteId: z.string().trim().optional().nullable(),
    siteName: z.string().trim().min(1, "Site name is required").max(200),
    siteAddress: z.string().max(500).optional().default(""),
    district: z.string().trim().min(1, "District is required").max(120),
    taluka: z.string().trim().max(120).optional().default(""),
    city: z.string().trim().max(120).optional().default(""),
    state: z.string().trim().max(80).optional().default("Gujarat"),
    pinCode: z.string().trim().max(20).optional().default(""),
    supervisorId: z.string().trim().optional().nullable(),
    supervisorName: z.string().trim().max(160).optional().default(""),
    siteContact: z.string().trim().max(40).optional().default(""),
    assignedEmployee: z.string().trim().max(160).optional().default(""),
    notes: z.string().max(4000).optional().default(""),
    internalRemarks: z.string().max(4000).optional().default(""),
    submit: z.boolean().optional(),
    expectedRevision: z.number().int().positive().optional(),
  })
  .refine(
    (v) =>
      !v.applicationDate ||
      !v.submissionDeadline ||
      v.submissionDeadline >= v.applicationDate,
    {
      message: "Submission deadline must be on or after application date",
      path: ["submissionDeadline"],
    },
  );

export const workflowDecisionSchema = z.object({
  outcome: z.enum(["Approved", "Rejected", "Under Review"]),
  remarks: z.string().trim().min(1, "Remarks are required").max(2000),
  supportingDocument: z.string().trim().max(300).optional(),
  expectedRevision: z.number().int().positive().optional(),
});

export const bankGuaranteeSchema = z
  .object({
    guaranteeId: z.string().trim().min(1).max(80),
    guaranteeNumber: z.string().trim().min(1).max(120),
    tenderId: z.string().trim().min(1),
    guaranteeType: z.enum([
      "Bid Security",
      "Performance",
      "Advance Payment",
      "Retention",
      "Mobilization",
    ]),
    beneficiary: z.string().trim().min(1).max(200),
    applicant: z.string().trim().min(1).max(200),
    issuingBank: z.string().trim().min(1).max(200),
    bankBranch: z.string().trim().min(1).max(200),
    guaranteeAmount: z.number().finite().positive(),
    issueDate: z.string().min(1).max(20),
    expiryDate: z.string().min(1).max(20),
    claimExpiryDate: z.string().min(1).max(20),
    status: z.enum([
      "Active",
      "Expiring Soon",
      "Expired",
      "Released",
      "Cancelled",
      "Claimed",
    ]),
    confirmationStatus: z.enum(["Pending", "Confirmed", "Rejected"]),
    remarks: z.string().max(2000).optional().default(""),
    expectedRevision: z.number().int().positive().optional(),
  })
  .refine((v) => v.expiryDate >= v.issueDate, {
    message: "Expiry date must be on or after issue date",
    path: ["expiryDate"],
  })
  .refine((v) => v.claimExpiryDate >= v.expiryDate, {
    message: "Claim expiry date must be on or after expiry date",
    path: ["claimExpiryDate"],
  });

export const paymentInputSchema = z.object({
  paymentId: z.string().trim().min(1).max(80),
  tenderId: z.string().trim().min(1),
  feeAmount: z.number().finite().min(0),
  emdAmount: z.number().finite().min(0),
  paymentType: z.enum(["Tender Fee", "EMD", "Combined"]),
  paymentMode: z.string().trim().min(1).max(80),
  transactionNumber: z.string().trim().min(1).max(120),
  receiptNumber: z.string().trim().min(1).max(120),
  paymentDate: z.string().min(1).max(20),
  bankName: z.string().trim().min(1).max(160),
  paymentStatus: z
    .enum(["Not Paid", "Paid", "Pending Verification", "Rejected", "Refunded", "Verified"])
    .default("Pending Verification"),
  remarks: z.string().max(2000).optional().default(""),
  expectedRevision: z.number().int().positive().optional(),
}).refine((v) => v.feeAmount > 0 || v.emdAmount > 0, {
  message: "Either Fee Amount or EMD Amount must be greater than zero",
  path: ["feeAmount"],
});

export const paymentVerifySchema = z.object({
  approved: z.boolean(),
  remarks: z.string().max(2000).optional(),
  expectedRevision: z.number().int().positive().optional(),
});

export const agreementInputSchema = z
  .object({
    agreementId: z.string().trim().min(1).max(80),
    tenderId: z.string().trim().min(1),
    agreementNumber: z.string().trim().min(1).max(120),
    agreementDate: z.string().min(1).max(20),
    securityDeposit: z.number().finite().min(0),
    startDate: z.string().min(1).max(20),
    endDate: z.string().min(1).max(20),
    contractorName: z.string().trim().min(1).max(200),
    approvalStatus: recordStatusSchema.default("Pending"),
    remarks: z.string().max(2000).optional().default(""),
    documentId: z.string().optional().nullable(),
    expectedRevision: z.number().int().positive().optional(),
  })
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, {
    message: "End date must be on or after start date",
    path: ["endDate"],
  });

export const workOrderInputSchema = z
  .object({
    workOrderId: z.string().trim().min(1).max(80),
    workOrderNumber: z.string().trim().min(1).max(120),
    tenderId: z.string().trim().min(1),
    contractorName: z.string().trim().min(1).max(200),
    orderDate: z.string().min(1).max(20),
    startDate: z.string().min(1).max(20),
    expectedCompletionDate: z.string().min(1).max(20),
    amount: z.number().finite().min(0),
    description: z.string().trim().min(1).max(4000),
    supervisorName: z.string().trim().min(1).max(160),
    status: recordStatusSchema.default("Not Started"),
    remarks: z.string().max(2000).optional().default(""),
    documentId: z.string().optional().nullable(),
    expectedRevision: z.number().int().positive().optional(),
  })
  .refine(
    (v) =>
      !v.startDate ||
      !v.expectedCompletionDate ||
      v.expectedCompletionDate >= v.startDate,
    {
      message: "Expected completion date must be on or after start date",
      path: ["expectedCompletionDate"],
    },
  );

export const workCompletionInputSchema = z
  .object({
    completionId: z.string().trim().min(1).max(80),
    tenderId: z.string().trim().min(1),
    workOrderId: z.string().trim().min(1).max(120),
    workStartDate: z.string().min(1).max(20),
    actualCompletionDate: z.string().min(1).max(20),
    approvedAmount: z.number().finite().min(0),
    description: z.string().trim().min(1).max(4000),
    inspectionDate: z.string().min(1).max(20),
    inspectionStatus: recordStatusSchema.default("Pending"),
    certificateNumber: z.string().trim().min(1).max(120),
    certificateDate: z.string().min(1).max(20),
    status: recordStatusSchema.default("Under Review"),
    remarks: z.string().max(2000).optional().default(""),
    expectedRevision: z.number().int().positive().optional(),
  })
  .refine(
    (v) =>
      !v.workStartDate ||
      !v.actualCompletionDate ||
      v.actualCompletionDate >= v.workStartDate,
    {
      message: "Actual completion date must be on or after work start date",
      path: ["actualCompletionDate"],
    },
  );

export const siteInputSchema = z.object({
  siteId: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(200),
  department: z.string().trim().min(1).max(160),
  address: z.string().trim().min(1).max(500),
  district: z.string().trim().min(1).max(120),
  taluka: z.string().trim().max(120).optional().default(""),
  city: z.string().trim().min(1).max(120),
  state: z.string().trim().min(1).max(80).default("Gujarat"),
  pinCode: z.string().trim().min(1).max(20),
  description: z.string().max(2000).optional().default(""),
  status: recordStatusSchema.default("Approved"),
  expectedRevision: z.number().int().positive().optional(),
});

export const supervisorInputSchema = z.object({
  supervisorId: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(160),
  mobile: z.string().trim().regex(/^\d{10}$/, "Enter a valid 10-digit mobile number"),
  email: z.string().trim().email("Enter a valid email address").max(200),
  designation: z.string().trim().min(1).max(120),
  assignedSiteId: z.string().trim().optional().nullable(),
  joiningDate: z.string().min(1).max(20),
  status: recordStatusSchema.default("Approved"),
  remarks: z.string().max(2000).optional().default(""),
  expectedRevision: z.number().int().positive().optional(),
});

export const dailyUpdateInputSchema = z.object({
  reportId: z.string().trim().max(80).optional(),
  reportDate: z.string().min(1).max(20),
  supervisorId: z.string().trim().min(1),
  siteId: z.string().trim().min(1),
  workOrderId: z.string().trim().optional().nullable(),
  workCompleted: z.string().trim().min(1).max(4000),
  progressPercent: z.number().int().min(0).max(100),
  workersPresent: z.number().int().min(0).max(100_000),
  materialsUsed: z.string().max(2000).optional().default(""),
  issues: z.string().max(2000).optional().default(""),
  nextDayPlan: z.string().max(2000).optional().default(""),
  safetyIncidents: z.number().int().min(0).max(10_000).default(0),
  status: z.enum(["On Track", "Delayed", "Blocked"]).default("On Track"),
  expectedRevision: z.number().int().positive().optional(),
});

const DANGEROUS_DOC_EXTENSIONS = new Set([
  "html",
  "htm",
  "svg",
  "js",
  "mjs",
  "cjs",
  "php",
  "exe",
  "sh",
  "bat",
  "cmd",
]);

export const documentRenameSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(240),
  fileName: z
    .string()
    .trim()
    .min(1, "File name is required")
    .max(200)
    .refine(
      (name) => {
        const parts = name.toLowerCase().split(".");
        if (parts.length <= 1) return true;
        return !DANGEROUS_DOC_EXTENSIONS.has(parts.pop() ?? "");
      },
      { message: "This file extension is not permitted for document names." },
    ),
  description: z.string().max(2000).optional(),
  category: documentCategorySchema.optional(),
});

export const settingsUpdateSchema = z.object({
  autoBackupEnabled: z.boolean().optional(),
  autoBackupIntervalMinutes: z.number().int().min(15).max(1440).optional(),
  autoSyncEnabled: z.boolean().optional(),
  maxUploadBytes: z.number().int().min(1024 * 1024).max(100 * 1024 * 1024).optional(),
  allowedExtensions: z.array(z.string().trim().min(1).max(12)).max(40).optional(),
  organizationName: z.string().trim().min(2).max(200).optional(),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().max(200).optional().default(""),
  sortBy: z.string().max(60).optional().default("updatedAt"),
  sortDir: z.enum(["asc", "desc"]).optional().default("desc"),
});
