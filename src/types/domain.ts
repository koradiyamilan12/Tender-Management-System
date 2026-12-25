export type Role = "Administrator" | "Supervisor" | "Viewer";
export type RecordStatus =
  | "Not Started"
  | "Draft"
  | "Pending"
  | "Under Review"
  | "Approved"
  | "Rejected"
  | "Completed"
  | "On Hold"
  | "Submitted"
  | "In Progress"
  | "Assigned"
  | "Cancelled";
export type WorkflowStage =
  | "Draft"
  | "Submitted"
  | "Fee / EMD Verification"
  | "Tender Approval"
  | "SD Agreement"
  | "Work Order"
  | "Work Execution"
  | "Work Completion"
  | "Closed";
export type ModuleKey =
  | "tenders"
  | "bankGuarantees"
  | "payments"
  | "agreements"
  | "workOrders"
  | "completions"
  | "sites"
  | "supervisors"
  | "documents"
  | "approvals"
  | "dailyUpdates";

export type SyncState =
  | "local-only"
  | "pending"
  | "uploading"
  | "synced"
  | "failed"
  | "conflict";

export interface SyncMetadata {
  revision?: number;
  deviceId?: string;
  checksum?: string;
  syncStatus?: SyncState;
  lastSyncedAt?: string;
  driveFileId?: string;
  driveParentId?: string;
  deleted?: boolean;
}

export interface BaseRecord extends SyncMetadata {
  id: string;
  createdAt: string;
  updatedAt: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  remember?: boolean;
}

export interface Tender extends BaseRecord {
  tenderId: string;
  tenderNumber: string;
  name: string;
  referenceNumber: string;
  department: string;
  organization: string;
  category: string;
  tenderType: string;
  description: string;
  applicationDate: string;
  submissionDeadline: string;
  openingDate: string;
  amount: number;
  emdAmount: number;
  feeAmount: number;
  securityDeposit: number;
  validityDays: number;
  paymentMode: string;
  financialRemarks: string;
  siteId?: string;
  siteName: string;
  siteAddress: string;
  district: string;
  taluka: string;
  city: string;
  state: string;
  pinCode: string;
  supervisorId?: string;
  supervisorName: string;
  siteContact: string;
  assignedEmployee: string;
  notes: string;
  internalRemarks: string;
  status: RecordStatus;
  workflowStage: WorkflowStage;
}

export interface Approval extends BaseRecord {
  tenderId: string;
  stage: WorkflowStage | "Fee / EMD Verification";
  previousStatus: RecordStatus;
  newStatus: RecordStatus;
  changedBy: string;
  remarks: string;
  supportingDocument?: string;
  rejectionReason?: string;
}

export interface Payment extends BaseRecord {
  paymentId: string;
  tenderId: string;
  tenderName: string;
  feeAmount: number;
  emdAmount: number;
  paymentType: "Tender Fee" | "EMD" | "Combined";
  paymentMode: string;
  transactionNumber: string;
  receiptNumber: string;
  paymentDate: string;
  bankName: string;
  paymentStatus:
    | "Not Paid"
    | "Paid"
    | "Pending Verification"
    | "Verified"
    | "Rejected"
    | "Refunded";
  verificationStatus: RecordStatus;
  verifiedBy?: string;
  verificationDate?: string;
  remarks: string;
  receiptAttachment?: string;
}

export interface Agreement extends BaseRecord {
  agreementId: string;
  tenderId: string;
  tenderName: string;
  agreementNumber: string;
  agreementDate: string;
  securityDeposit: number;
  startDate: string;
  endDate: string;
  contractorName: string;
  department: string;
  approvalStatus: RecordStatus;
  remarks: string;
  documentId?: string;
}

export interface WorkOrder extends BaseRecord {
  workOrderId: string;
  workOrderNumber: string;
  tenderId: string;
  tenderName: string;
  department: string;
  siteName: string;
  contractorName: string;
  orderDate: string;
  startDate: string;
  expectedCompletionDate: string;
  amount: number;
  description: string;
  supervisorName: string;
  status: RecordStatus;
  remarks: string;
  documentId?: string;
}

export interface WorkCompletion extends BaseRecord {
  completionId: string;
  tenderId: string;
  workOrderId: string;
  siteName: string;
  supervisorName: string;
  workStartDate: string;
  actualCompletionDate: string;
  approvedAmount: number;
  description: string;
  inspectionDate: string;
  inspectionStatus: RecordStatus;
  certificateNumber: string;
  certificateDate: string;
  status: RecordStatus;
  remarks: string;
}

export interface Site extends BaseRecord {
  siteId: string;
  name: string;
  department: string;
  address: string;
  district: string;
  taluka: string;
  city: string;
  state: string;
  pinCode: string;
  description: string;
  status: RecordStatus;
}

export interface Supervisor extends BaseRecord {
  supervisorId: string;
  name: string;
  mobile: string;
  email: string;
  designation: string;
  assignedSiteId?: string;
  assignedSiteName?: string;
  joiningDate: string;
  status: RecordStatus;
  remarks: string;
}

export interface SupervisorDailyUpdate extends BaseRecord {
  reportId: string;
  reportDate: string;
  supervisorId: string;
  supervisorName: string;
  siteId: string;
  siteName: string;
  workOrderId?: string;
  workOrderNumber?: string;
  workCompleted: string;
  progressPercent: number;
  workersPresent: number;
  materialsUsed: string;
  issues: string;
  nextDayPlan: string;
  safetyIncidents: number;
  status: "On Track" | "Delayed" | "Blocked";
}

export type BankGuaranteeStatus =
  | "Active"
  | "Expiring Soon"
  | "Expired"
  | "Released"
  | "Cancelled"
  | "Claimed";
export type BankGuaranteeConfirmation = "Pending" | "Confirmed" | "Rejected";

export interface BankGuarantee extends BaseRecord {
  guaranteeId: string;
  guaranteeNumber: string;
  tenderId: string;
  tenderName: string;
  guaranteeType:
    | "Bid Security"
    | "Performance"
    | "Advance Payment"
    | "Retention"
    | "Mobilization";
  beneficiary: string;
  applicant: string;
  issuingBank: string;
  bankBranch: string;
  guaranteeAmount: number;
  currency: "INR";
  issueDate: string;
  expiryDate: string;
  claimExpiryDate: string;
  status: BankGuaranteeStatus;
  confirmationStatus: BankGuaranteeConfirmation;
  remarks: string;
}

export type DocumentCategory =
  | "Tender Documents"
  | "Application Forms"
  | "Fee Receipts"
  | "EMD Receipts"
  | "Approval Letters"
  | "SD Agreements"
  | "Work Orders"
  | "Work Completion Certificates"
  | "Site Photographs"
  | "Inspection Reports"
  | "Other Documents";

export interface ManagedDocument extends BaseRecord {
  documentId: string;
  tenderId?: string;
  title: string;
  category: DocumentCategory;
  fileName: string;
  mimeType: string;
  size: number;
  source: "Upload" | "Generated";
  description: string;
  attachmentKey?: string;
  uploadedAt?: string;
  sha256?: string;
  storageState?: "local-only" | "synced" | "missing-binary";
  driveFolderId?: string;
  driveWebViewLink?: string;
  uploadError?: string;
}

export interface StoredAttachmentMetadata {
  key: string;
  documentId: string;
  fileName: string;
  mimeType: string;
  size: number;
  checksum: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredAttachmentBlob {
  key: string;
  blob: Blob;
}

export interface StoredAttachment extends StoredAttachmentMetadata {
  blob: Blob;
}

export interface Notification extends BaseRecord {
  notificationId: string;
  title: string;
  message: string;
  kind: "deadline" | "approval" | "payment" | "agreement" | "work";
  read: boolean;
  tenderId?: string;
  dueDate?: string;
}

export type CalendarEventType =
  | "Tender Deadline"
  | "Tender Opening"
  | "Payment"
  | "Agreement"
  | "Work Order"
  | "Work Completion"
  | "Supervisor Update";
export type CalendarEventUrgency =
  | "overdue"
  | "dueSoon"
  | "scheduled"
  | "completed";

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  type: CalendarEventType;
  urgency: CalendarEventUrgency;
  tenderId?: string;
  tenderName?: string;
  department: string;
  siteName: string;
  supervisorName: string;
  status: string;
  target: string;
  message: string;
}

export interface AuditFieldChange {
  field: string;
  before: unknown;
  after: unknown;
}

export interface AuditLog extends BaseRecord {
  logId: string;
  action: string;
  module: string;
  recordId: string;
  description: string;
  user: string;
  previousValue?: string;
  newValue?: string;
  changedFields?: AuditFieldChange[];
}

export interface AppSettings {
  schemaVersion: number;
  sidebarCollapsed: boolean;
  theme: "light" | "dark";
  initialized: boolean;
  autoBackupEnabled?: boolean;
  autoBackupIntervalMinutes?: number;
  autoSyncEnabled?: boolean;
  maxUploadBytes?: number;
  allowedExtensions?: string[];
  lastBackupAt?: string;
  lastSyncAt?: string;
  deviceId?: string;
}

export interface AppData {
  tenders: Tender[];
  bankGuarantees: BankGuarantee[];
  approvals: Approval[];
  payments: Payment[];
  agreements: Agreement[];
  workOrders: WorkOrder[];
  completions: WorkCompletion[];
  sites: Site[];
  supervisors: Supervisor[];
  dailyUpdates: SupervisorDailyUpdate[];
  documents: ManagedDocument[];
  notifications: Notification[];
  auditLogs: AuditLog[];
  settings: AppSettings;
  user: User | null;
}

export type AnyEntity =
  | Tender
  | BankGuarantee
  | Payment
  | Agreement
  | WorkOrder
  | WorkCompletion
  | Site
  | Supervisor
  | SupervisorDailyUpdate
  | ManagedDocument
  | Approval;

export const workflowOrder: WorkflowStage[] = [
  "Draft",
  "Submitted",
  "Fee / EMD Verification",
  "Tender Approval",
  "SD Agreement",
  "Work Order",
  "Work Execution",
  "Work Completion",
  "Closed",
];

export const DOCUMENT_CATEGORIES: DocumentCategory[] = [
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
];

export const DEFAULT_ALLOWED_EXTENSIONS = [
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "csv",
  "jpg",
  "jpeg",
  "png",
  "webp",
  "txt",
];

export const DEFAULT_MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB
