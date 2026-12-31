CREATE TABLE `notification_user_state` (
	`org_id` text NOT NULL,
	`notification_id` text NOT NULL,
	`user_id` text NOT NULL,
	`read` integer DEFAULT false NOT NULL,
	`read_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`org_id`, `notification_id`, `user_id`),
	FOREIGN KEY (`org_id`,`notification_id`) REFERENCES `notifications`(`org_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`org_id`,`user_id`) REFERENCES `users`(`org_id`,`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "notif_state_read_chk" CHECK("notification_user_state"."read" IN (0, 1))
);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`org_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`csrf_token` text NOT NULL,
	`expires_at` text NOT NULL,
	`remember` integer DEFAULT false NOT NULL,
	`user_agent` text,
	`ip_hash` text,
	`created_at` text NOT NULL,
	`last_seen_at` text NOT NULL,
	FOREIGN KEY (`org_id`,`user_id`) REFERENCES `users`(`org_id`,`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "sessions_remember_chk" CHECK("__new_sessions"."remember" IN (0, 1))
);
--> statement-breakpoint
INSERT INTO `__new_sessions`("id", "user_id", "org_id", "token_hash", "csrf_token", "expires_at", "remember", "user_agent", "ip_hash", "created_at", "last_seen_at") SELECT "id", "user_id", "org_id", "token_hash", "csrf_token", "expires_at", "remember", "user_agent", "ip_hash", "created_at", "last_seen_at" FROM `sessions`;--> statement-breakpoint
DROP TABLE `sessions`;--> statement-breakpoint
ALTER TABLE `__new_sessions` RENAME TO `sessions`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_token_hash_unique` ON `sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `sessions_expires_idx` ON `sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `__new_approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`tender_id` text NOT NULL,
	`stage` text NOT NULL,
	`previous_status` text NOT NULL,
	`new_status` text NOT NULL,
	`changed_by_user_id` text,
	`changed_by` text NOT NULL,
	`remarks` text NOT NULL,
	`supporting_document` text,
	`rejection_reason` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`,`tender_id`) REFERENCES `tenders`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "approvals_stage_chk" CHECK("__new_approvals"."stage" IN ('Draft','Submitted','Fee / EMD Verification','Tender Approval','SD Agreement','Work Order','Work Execution','Work Completion','Closed')),
	CONSTRAINT "approvals_prev_status_chk" CHECK("__new_approvals"."previous_status" IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT "approvals_new_status_chk" CHECK("__new_approvals"."new_status" IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled'))
);
--> statement-breakpoint
INSERT INTO `__new_approvals`("id", "org_id", "tender_id", "stage", "previous_status", "new_status", "changed_by_user_id", "changed_by", "remarks", "supporting_document", "rejection_reason", "created_at") SELECT "id", "org_id", "tender_id", "stage", "previous_status", "new_status", "changed_by_user_id", "changed_by", "remarks", "supporting_document", "rejection_reason", "created_at" FROM `approvals`;--> statement-breakpoint
DROP TABLE `approvals`;--> statement-breakpoint
ALTER TABLE `__new_approvals` RENAME TO `approvals`;--> statement-breakpoint
CREATE INDEX `approvals_org_tender_created_idx` ON `approvals` (`org_id`,`tender_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `approvals_org_status_idx` ON `approvals` (`org_id`,`new_status`);--> statement-breakpoint
CREATE INDEX `approvals_org_created_idx` ON `approvals` (`org_id`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `__new_supervisors` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`supervisor_id` text NOT NULL,
	`name` text NOT NULL,
	`mobile` text NOT NULL,
	`email` text NOT NULL,
	`designation` text DEFAULT 'Site Supervisor' NOT NULL,
	`assigned_site_id` text,
	`joining_date` text NOT NULL,
	`status` text DEFAULT 'Approved' NOT NULL,
	`remarks` text DEFAULT '' NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`deleted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`,`assigned_site_id`) REFERENCES `sites`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "supervisors_status_chk" CHECK("__new_supervisors"."status" IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT "supervisors_revision_chk" CHECK("__new_supervisors"."revision" >= 1)
);
--> statement-breakpoint
INSERT INTO `__new_supervisors`("id", "org_id", "supervisor_id", "name", "mobile", "email", "designation", "assigned_site_id", "joining_date", "status", "remarks", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by") SELECT "id", "org_id", "supervisor_id", "name", "mobile", "email", "designation", "assigned_site_id", "joining_date", "status", "remarks", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by" FROM `supervisors`;--> statement-breakpoint
DROP TABLE `supervisors`;--> statement-breakpoint
ALTER TABLE `__new_supervisors` RENAME TO `supervisors`;--> statement-breakpoint
CREATE UNIQUE INDEX `supervisors_org_id_uq` ON `supervisors` (`org_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `supervisors_org_sup_id_uq` ON `supervisors` (`org_id`,`supervisor_id`);--> statement-breakpoint
CREATE INDEX `supervisors_active_org_updated_idx` ON `supervisors` (`org_id`,`updated_at`,`id`) WHERE "supervisors"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `supervisors_active_org_site_idx` ON `supervisors` (`org_id`,`assigned_site_id`) WHERE "supervisors"."deleted_at" IS NULL AND "supervisors"."assigned_site_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `supervisors_active_org_status_idx` ON `supervisors` (`org_id`,`status`) WHERE "supervisors"."deleted_at" IS NULL;--> statement-breakpoint
CREATE TABLE `__new_tenders` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`tender_id` text NOT NULL,
	`tender_number` text NOT NULL,
	`name` text NOT NULL,
	`reference_number` text DEFAULT '' NOT NULL,
	`department` text NOT NULL,
	`organization` text DEFAULT '' NOT NULL,
	`category` text NOT NULL,
	`tender_type` text DEFAULT 'Open Tender' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`application_date` text NOT NULL,
	`submission_deadline` text NOT NULL,
	`opening_date` text DEFAULT '' NOT NULL,
	`amount_paise` integer DEFAULT 0 NOT NULL,
	`emd_amount_paise` integer DEFAULT 0 NOT NULL,
	`fee_amount_paise` integer DEFAULT 0 NOT NULL,
	`security_deposit_paise` integer DEFAULT 0 NOT NULL,
	`validity_days` integer DEFAULT 120 NOT NULL,
	`payment_mode` text DEFAULT 'NEFT' NOT NULL,
	`financial_remarks` text DEFAULT '' NOT NULL,
	`site_id` text,
	`site_name` text NOT NULL,
	`site_address` text DEFAULT '' NOT NULL,
	`district` text NOT NULL,
	`taluka` text DEFAULT '' NOT NULL,
	`city` text DEFAULT '' NOT NULL,
	`state` text DEFAULT 'Gujarat' NOT NULL,
	`pin_code` text DEFAULT '' NOT NULL,
	`supervisor_id` text,
	`supervisor_name` text DEFAULT '' NOT NULL,
	`site_contact` text DEFAULT '' NOT NULL,
	`assigned_employee` text NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`internal_remarks` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'Draft' NOT NULL,
	`workflow_stage` text DEFAULT 'Draft' NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`deleted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`,`site_id`) REFERENCES `sites`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`,`supervisor_id`) REFERENCES `supervisors`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "tenders_amount_chk" CHECK("__new_tenders"."amount_paise" >= 0),
	CONSTRAINT "tenders_emd_chk" CHECK("__new_tenders"."emd_amount_paise" >= 0),
	CONSTRAINT "tenders_fee_chk" CHECK("__new_tenders"."fee_amount_paise" >= 0),
	CONSTRAINT "tenders_sd_chk" CHECK("__new_tenders"."security_deposit_paise" >= 0),
	CONSTRAINT "tenders_validity_chk" CHECK("__new_tenders"."validity_days" >= 1 AND "__new_tenders"."validity_days" <= 3650),
	CONSTRAINT "tenders_status_chk" CHECK("__new_tenders"."status" IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT "tenders_stage_chk" CHECK("__new_tenders"."workflow_stage" IN ('Draft','Submitted','Fee / EMD Verification','Tender Approval','SD Agreement','Work Order','Work Execution','Work Completion','Closed')),
	CONSTRAINT "tenders_revision_chk" CHECK("__new_tenders"."revision" >= 1)
);
--> statement-breakpoint
INSERT INTO `__new_tenders`("id", "org_id", "tender_id", "tender_number", "name", "reference_number", "department", "organization", "category", "tender_type", "description", "application_date", "submission_deadline", "opening_date", "amount_paise", "emd_amount_paise", "fee_amount_paise", "security_deposit_paise", "validity_days", "payment_mode", "financial_remarks", "site_id", "site_name", "site_address", "district", "taluka", "city", "state", "pin_code", "supervisor_id", "supervisor_name", "site_contact", "assigned_employee", "notes", "internal_remarks", "status", "workflow_stage", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by") SELECT "id", "org_id", "tender_id", "tender_number", "name", "reference_number", "department", "organization", "category", "tender_type", "description", "application_date", "submission_deadline", "opening_date", "amount_paise", "emd_amount_paise", "fee_amount_paise", "security_deposit_paise", "validity_days", "payment_mode", "financial_remarks", "site_id", "site_name", "site_address", "district", "taluka", "city", "state", "pin_code", "supervisor_id", "supervisor_name", "site_contact", "assigned_employee", "notes", "internal_remarks", "status", "workflow_stage", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by" FROM `tenders`;--> statement-breakpoint
DROP TABLE `tenders`;--> statement-breakpoint
ALTER TABLE `__new_tenders` RENAME TO `tenders`;--> statement-breakpoint
CREATE UNIQUE INDEX `tenders_org_id_uq` ON `tenders` (`org_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `tenders_org_tender_id_uq` ON `tenders` (`org_id`,`tender_id`);--> statement-breakpoint
CREATE INDEX `tenders_active_org_updated_idx` ON `tenders` (`org_id`,`updated_at`,`id`) WHERE "tenders"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `tenders_active_org_status_deadline_idx` ON `tenders` (`org_id`,`status`,`submission_deadline`,`id`) WHERE "tenders"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `tenders_active_org_deadline_idx` ON `tenders` (`org_id`,`submission_deadline`,`id`) WHERE "tenders"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `tenders_active_org_stage_idx` ON `tenders` (`org_id`,`workflow_stage`) WHERE "tenders"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `tenders_active_org_dept_idx` ON `tenders` (`org_id`,`department`) WHERE "tenders"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `tenders_active_org_app_date_idx` ON `tenders` (`org_id`,`application_date`,`id`) WHERE "tenders"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `tenders_active_org_amount_idx` ON `tenders` (`org_id`,`amount_paise`,`id`) WHERE "tenders"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `tenders_active_org_sup_idx` ON `tenders` (`org_id`,`supervisor_id`,`updated_at`,`id`) WHERE "tenders"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `tenders_active_org_site_idx` ON `tenders` (`org_id`,`site_id`) WHERE "tenders"."deleted_at" IS NULL AND "tenders"."site_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `__new_bank_guarantees` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`guarantee_id` text NOT NULL,
	`guarantee_number` text NOT NULL,
	`tender_id` text NOT NULL,
	`guarantee_type` text NOT NULL,
	`beneficiary` text NOT NULL,
	`applicant` text NOT NULL,
	`issuing_bank` text NOT NULL,
	`bank_branch` text NOT NULL,
	`guarantee_amount_paise` integer DEFAULT 0 NOT NULL,
	`currency` text DEFAULT 'INR' NOT NULL,
	`issue_date` text NOT NULL,
	`expiry_date` text NOT NULL,
	`claim_expiry_date` text NOT NULL,
	`status` text DEFAULT 'Active' NOT NULL,
	`confirmation_status` text DEFAULT 'Pending' NOT NULL,
	`remarks` text DEFAULT '' NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`deleted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`,`tender_id`) REFERENCES `tenders`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "bg_amount_chk" CHECK("__new_bank_guarantees"."guarantee_amount_paise" >= 0),
	CONSTRAINT "bg_currency_chk" CHECK("__new_bank_guarantees"."currency" = 'INR'),
	CONSTRAINT "bg_type_chk" CHECK("__new_bank_guarantees"."guarantee_type" IN ('Bid Security','Performance','Advance Payment','Retention','Mobilization')),
	CONSTRAINT "bg_status_chk" CHECK("__new_bank_guarantees"."status" IN ('Active','Expiring Soon','Expired','Released','Cancelled','Claimed')),
	CONSTRAINT "bg_confirm_chk" CHECK("__new_bank_guarantees"."confirmation_status" IN ('Pending','Confirmed','Rejected')),
	CONSTRAINT "bg_dates_chk" CHECK("__new_bank_guarantees"."expiry_date" >= "__new_bank_guarantees"."issue_date" AND "__new_bank_guarantees"."claim_expiry_date" >= "__new_bank_guarantees"."expiry_date"),
	CONSTRAINT "bg_revision_chk" CHECK("__new_bank_guarantees"."revision" >= 1)
);
--> statement-breakpoint
INSERT INTO `__new_bank_guarantees`("id", "org_id", "guarantee_id", "guarantee_number", "tender_id", "guarantee_type", "beneficiary", "applicant", "issuing_bank", "bank_branch", "guarantee_amount_paise", "currency", "issue_date", "expiry_date", "claim_expiry_date", "status", "confirmation_status", "remarks", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by") SELECT "id", "org_id", "guarantee_id", "guarantee_number", "tender_id", "guarantee_type", "beneficiary", "applicant", "issuing_bank", "bank_branch", "guarantee_amount_paise", "currency", "issue_date", "expiry_date", "claim_expiry_date", "status", "confirmation_status", "remarks", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by" FROM `bank_guarantees`;--> statement-breakpoint
DROP TABLE `bank_guarantees`;--> statement-breakpoint
ALTER TABLE `__new_bank_guarantees` RENAME TO `bank_guarantees`;--> statement-breakpoint
CREATE UNIQUE INDEX `bg_org_guarantee_id_uq` ON `bank_guarantees` (`org_id`,`guarantee_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `bg_org_guarantee_num_uq` ON `bank_guarantees` (`org_id`,`guarantee_number`);--> statement-breakpoint
CREATE INDEX `bg_active_org_updated_idx` ON `bank_guarantees` (`org_id`,`updated_at`,`id`) WHERE "bank_guarantees"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `bg_active_org_tender_idx` ON `bank_guarantees` (`org_id`,`tender_id`) WHERE "bank_guarantees"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `bg_active_org_status_idx` ON `bank_guarantees` (`org_id`,`status`) WHERE "bank_guarantees"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `bg_active_org_expiry_idx` ON `bank_guarantees` (`org_id`,`expiry_date`,`id`) WHERE "bank_guarantees"."deleted_at" IS NULL;--> statement-breakpoint
CREATE TABLE `__new_daily_updates` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`report_id` text NOT NULL,
	`report_date` text NOT NULL,
	`supervisor_id` text NOT NULL,
	`site_id` text NOT NULL,
	`work_order_id` text,
	`work_completed` text NOT NULL,
	`progress_percent` integer DEFAULT 0 NOT NULL,
	`workers_present` integer DEFAULT 0 NOT NULL,
	`materials_used` text DEFAULT '' NOT NULL,
	`issues` text DEFAULT '' NOT NULL,
	`next_day_plan` text DEFAULT '' NOT NULL,
	`safety_incidents` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'On Track' NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`deleted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`,`supervisor_id`) REFERENCES `supervisors`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`,`site_id`) REFERENCES `sites`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`,`work_order_id`) REFERENCES `work_orders`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "daily_progress_chk" CHECK("__new_daily_updates"."progress_percent" >= 0 AND "__new_daily_updates"."progress_percent" <= 100),
	CONSTRAINT "daily_workers_chk" CHECK("__new_daily_updates"."workers_present" >= 0),
	CONSTRAINT "daily_safety_chk" CHECK("__new_daily_updates"."safety_incidents" >= 0),
	CONSTRAINT "daily_status_chk" CHECK("__new_daily_updates"."status" IN ('On Track','Delayed','Blocked')),
	CONSTRAINT "daily_revision_chk" CHECK("__new_daily_updates"."revision" >= 1)
);
--> statement-breakpoint
INSERT INTO `__new_daily_updates`("id", "org_id", "report_id", "report_date", "supervisor_id", "site_id", "work_order_id", "work_completed", "progress_percent", "workers_present", "materials_used", "issues", "next_day_plan", "safety_incidents", "status", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by") SELECT "id", "org_id", "report_id", "report_date", "supervisor_id", "site_id", "work_order_id", "work_completed", "progress_percent", "workers_present", "materials_used", "issues", "next_day_plan", "safety_incidents", "status", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by" FROM `daily_updates`;--> statement-breakpoint
DROP TABLE `daily_updates`;--> statement-breakpoint
ALTER TABLE `__new_daily_updates` RENAME TO `daily_updates`;--> statement-breakpoint
CREATE UNIQUE INDEX `daily_org_report_id_uq` ON `daily_updates` (`org_id`,`report_id`);--> statement-breakpoint
CREATE INDEX `daily_active_org_date_idx` ON `daily_updates` (`org_id`,`report_date`,`created_at`,`id`) WHERE "daily_updates"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `daily_active_org_sup_idx` ON `daily_updates` (`org_id`,`supervisor_id`) WHERE "daily_updates"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `daily_active_org_site_idx` ON `daily_updates` (`org_id`,`site_id`) WHERE "daily_updates"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `daily_active_org_wo_idx` ON `daily_updates` (`org_id`,`work_order_id`) WHERE "daily_updates"."deleted_at" IS NULL AND "daily_updates"."work_order_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `daily_active_org_status_idx` ON `daily_updates` (`org_id`,`status`) WHERE "daily_updates"."deleted_at" IS NULL;--> statement-breakpoint
CREATE TABLE `__new_payments` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`payment_id` text NOT NULL,
	`tender_id` text NOT NULL,
	`fee_amount_paise` integer DEFAULT 0 NOT NULL,
	`emd_amount_paise` integer DEFAULT 0 NOT NULL,
	`payment_type` text NOT NULL,
	`payment_mode` text NOT NULL,
	`transaction_number` text NOT NULL,
	`receipt_number` text NOT NULL,
	`payment_date` text NOT NULL,
	`bank_name` text NOT NULL,
	`payment_status` text DEFAULT 'Pending Verification' NOT NULL,
	`verification_status` text DEFAULT 'Pending' NOT NULL,
	`verified_by` text,
	`verified_by_user_id` text,
	`verification_date` text,
	`remarks` text DEFAULT '' NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`deleted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`,`tender_id`) REFERENCES `tenders`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "payments_fee_chk" CHECK("__new_payments"."fee_amount_paise" >= 0),
	CONSTRAINT "payments_emd_chk" CHECK("__new_payments"."emd_amount_paise" >= 0),
	CONSTRAINT "payments_type_chk" CHECK("__new_payments"."payment_type" IN ('Tender Fee','EMD','Combined')),
	CONSTRAINT "payments_status_chk" CHECK("__new_payments"."payment_status" IN ('Not Paid','Paid','Pending Verification','Verified','Rejected','Refunded')),
	CONSTRAINT "payments_ver_status_chk" CHECK("__new_payments"."verification_status" IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT "payments_revision_chk" CHECK("__new_payments"."revision" >= 1)
);
--> statement-breakpoint
INSERT INTO `__new_payments`("id", "org_id", "payment_id", "tender_id", "fee_amount_paise", "emd_amount_paise", "payment_type", "payment_mode", "transaction_number", "receipt_number", "payment_date", "bank_name", "payment_status", "verification_status", "verified_by", "verified_by_user_id", "verification_date", "remarks", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by") SELECT "id", "org_id", "payment_id", "tender_id", "fee_amount_paise", "emd_amount_paise", "payment_type", "payment_mode", "transaction_number", "receipt_number", "payment_date", "bank_name", "payment_status", "verification_status", "verified_by", "verified_by_user_id", "verification_date", "remarks", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by" FROM `payments`;--> statement-breakpoint
DROP TABLE `payments`;--> statement-breakpoint
ALTER TABLE `__new_payments` RENAME TO `payments`;--> statement-breakpoint
CREATE UNIQUE INDEX `payments_org_payment_id_uq` ON `payments` (`org_id`,`payment_id`);--> statement-breakpoint
CREATE INDEX `payments_active_org_updated_idx` ON `payments` (`org_id`,`updated_at`,`id`) WHERE "payments"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `payments_active_org_tender_idx` ON `payments` (`org_id`,`tender_id`) WHERE "payments"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `payments_active_org_status_idx` ON `payments` (`org_id`,`payment_status`) WHERE "payments"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `payments_active_org_ver_idx` ON `payments` (`org_id`,`verification_status`) WHERE "payments"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `payments_active_org_date_idx` ON `payments` (`org_id`,`payment_date`,`id`) WHERE "payments"."deleted_at" IS NULL;--> statement-breakpoint
CREATE TABLE `__new_sd_agreements` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`agreement_id` text NOT NULL,
	`tender_id` text NOT NULL,
	`agreement_number` text NOT NULL,
	`agreement_date` text NOT NULL,
	`security_deposit_paise` integer DEFAULT 0 NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`contractor_name` text NOT NULL,
	`approval_status` text DEFAULT 'Pending' NOT NULL,
	`remarks` text DEFAULT '' NOT NULL,
	`document_id` text,
	`revision` integer DEFAULT 1 NOT NULL,
	`deleted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`,`tender_id`) REFERENCES `tenders`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`,`document_id`) REFERENCES `documents`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "agreements_sd_chk" CHECK("__new_sd_agreements"."security_deposit_paise" >= 0),
	CONSTRAINT "agreements_status_chk" CHECK("__new_sd_agreements"."approval_status" IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT "agreements_revision_chk" CHECK("__new_sd_agreements"."revision" >= 1)
);
--> statement-breakpoint
INSERT INTO `__new_sd_agreements`("id", "org_id", "agreement_id", "tender_id", "agreement_number", "agreement_date", "security_deposit_paise", "start_date", "end_date", "contractor_name", "approval_status", "remarks", "document_id", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by") SELECT "id", "org_id", "agreement_id", "tender_id", "agreement_number", "agreement_date", "security_deposit_paise", "start_date", "end_date", "contractor_name", "approval_status", "remarks", "document_id", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by" FROM `sd_agreements`;--> statement-breakpoint
DROP TABLE `sd_agreements`;--> statement-breakpoint
ALTER TABLE `__new_sd_agreements` RENAME TO `sd_agreements`;--> statement-breakpoint
CREATE UNIQUE INDEX `agreements_org_agreement_id_uq` ON `sd_agreements` (`org_id`,`agreement_id`);--> statement-breakpoint
CREATE INDEX `agreements_active_org_updated_idx` ON `sd_agreements` (`org_id`,`updated_at`,`id`) WHERE "sd_agreements"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `agreements_active_org_tender_idx` ON `sd_agreements` (`org_id`,`tender_id`) WHERE "sd_agreements"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `agreements_active_org_status_idx` ON `sd_agreements` (`org_id`,`approval_status`) WHERE "sd_agreements"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `agreements_active_org_end_idx` ON `sd_agreements` (`org_id`,`end_date`,`id`) WHERE "sd_agreements"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `agreements_active_org_doc_idx` ON `sd_agreements` (`org_id`,`document_id`) WHERE "sd_agreements"."deleted_at" IS NULL AND "sd_agreements"."document_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `__new_work_completions` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`completion_id` text NOT NULL,
	`tender_id` text NOT NULL,
	`work_order_id` text NOT NULL,
	`work_start_date` text NOT NULL,
	`actual_completion_date` text NOT NULL,
	`approved_amount_paise` integer DEFAULT 0 NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`inspection_date` text NOT NULL,
	`inspection_status` text DEFAULT 'Pending' NOT NULL,
	`certificate_number` text NOT NULL,
	`certificate_date` text NOT NULL,
	`status` text DEFAULT 'Under Review' NOT NULL,
	`remarks` text DEFAULT '' NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`deleted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`,`tender_id`) REFERENCES `tenders`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`,`work_order_id`) REFERENCES `work_orders`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "wc_amount_chk" CHECK("__new_work_completions"."approved_amount_paise" >= 0),
	CONSTRAINT "wc_insp_status_chk" CHECK("__new_work_completions"."inspection_status" IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT "wc_status_chk" CHECK("__new_work_completions"."status" IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT "wc_revision_chk" CHECK("__new_work_completions"."revision" >= 1)
);
--> statement-breakpoint
INSERT INTO `__new_work_completions`("id", "org_id", "completion_id", "tender_id", "work_order_id", "work_start_date", "actual_completion_date", "approved_amount_paise", "description", "inspection_date", "inspection_status", "certificate_number", "certificate_date", "status", "remarks", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by") SELECT "id", "org_id", "completion_id", "tender_id", "work_order_id", "work_start_date", "actual_completion_date", "approved_amount_paise", "description", "inspection_date", "inspection_status", "certificate_number", "certificate_date", "status", "remarks", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by" FROM `work_completions`;--> statement-breakpoint
DROP TABLE `work_completions`;--> statement-breakpoint
ALTER TABLE `__new_work_completions` RENAME TO `work_completions`;--> statement-breakpoint
CREATE UNIQUE INDEX `wc_org_completion_id_uq` ON `work_completions` (`org_id`,`completion_id`);--> statement-breakpoint
CREATE INDEX `wc_active_org_updated_idx` ON `work_completions` (`org_id`,`updated_at`,`id`) WHERE "work_completions"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `wc_active_org_tender_idx` ON `work_completions` (`org_id`,`tender_id`) WHERE "work_completions"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `wc_active_org_wo_idx` ON `work_completions` (`org_id`,`work_order_id`) WHERE "work_completions"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `wc_active_org_insp_idx` ON `work_completions` (`org_id`,`inspection_status`) WHERE "work_completions"."deleted_at" IS NULL;--> statement-breakpoint
CREATE TABLE `__new_work_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`work_order_id` text NOT NULL,
	`work_order_number` text NOT NULL,
	`tender_id` text NOT NULL,
	`contractor_name` text NOT NULL,
	`order_date` text NOT NULL,
	`start_date` text NOT NULL,
	`expected_completion_date` text NOT NULL,
	`amount_paise` integer DEFAULT 0 NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`supervisor_name` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'Not Started' NOT NULL,
	`remarks` text DEFAULT '' NOT NULL,
	`document_id` text,
	`revision` integer DEFAULT 1 NOT NULL,
	`deleted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`,`tender_id`) REFERENCES `tenders`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`,`document_id`) REFERENCES `documents`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "wo_amount_chk" CHECK("__new_work_orders"."amount_paise" >= 0),
	CONSTRAINT "wo_status_chk" CHECK("__new_work_orders"."status" IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT "wo_revision_chk" CHECK("__new_work_orders"."revision" >= 1)
);
--> statement-breakpoint
INSERT INTO `__new_work_orders`("id", "org_id", "work_order_id", "work_order_number", "tender_id", "contractor_name", "order_date", "start_date", "expected_completion_date", "amount_paise", "description", "supervisor_name", "status", "remarks", "document_id", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by") SELECT "id", "org_id", "work_order_id", "work_order_number", "tender_id", "contractor_name", "order_date", "start_date", "expected_completion_date", "amount_paise", "description", "supervisor_name", "status", "remarks", "document_id", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by" FROM `work_orders`;--> statement-breakpoint
DROP TABLE `work_orders`;--> statement-breakpoint
ALTER TABLE `__new_work_orders` RENAME TO `work_orders`;--> statement-breakpoint
CREATE UNIQUE INDEX `wo_org_id_uq` ON `work_orders` (`org_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `wo_org_wo_id_uq` ON `work_orders` (`org_id`,`work_order_id`);--> statement-breakpoint
CREATE INDEX `wo_active_org_updated_idx` ON `work_orders` (`org_id`,`updated_at`,`id`) WHERE "work_orders"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `wo_active_org_tender_idx` ON `work_orders` (`org_id`,`tender_id`) WHERE "work_orders"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `wo_active_org_status_idx` ON `work_orders` (`org_id`,`status`) WHERE "work_orders"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `wo_active_org_due_idx` ON `work_orders` (`org_id`,`expected_completion_date`,`id`) WHERE "work_orders"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `wo_active_org_doc_idx` ON `work_orders` (`org_id`,`document_id`) WHERE "work_orders"."deleted_at" IS NULL AND "work_orders"."document_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `__new_documents` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`document_id` text NOT NULL,
	`tender_id` text,
	`title` text NOT NULL,
	`original_file_name` text NOT NULL,
	`file_name` text NOT NULL,
	`object_key` text,
	`mime_type` text NOT NULL,
	`size_bytes` integer DEFAULT 0 NOT NULL,
	`sha256` text,
	`category` text NOT NULL,
	`source` text DEFAULT 'Upload' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`upload_status` text DEFAULT 'pending' NOT NULL,
	`delete_status` text DEFAULT 'active' NOT NULL,
	`upload_error` text,
	`uploaded_at` text,
	`revision` integer DEFAULT 1 NOT NULL,
	`deleted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`,`tender_id`) REFERENCES `tenders`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "docs_size_chk" CHECK("__new_documents"."size_bytes" >= 0),
	CONSTRAINT "docs_source_chk" CHECK("__new_documents"."source" IN ('Upload','Generated')),
	CONSTRAINT "docs_upload_status_chk" CHECK("__new_documents"."upload_status" IN ('pending','uploading','ready','failed','missing')),
	CONSTRAINT "docs_delete_status_chk" CHECK("__new_documents"."delete_status" IN ('active','pending_delete','deleted')),
	CONSTRAINT "docs_revision_chk" CHECK("__new_documents"."revision" >= 1)
);
--> statement-breakpoint
INSERT INTO `__new_documents`("id", "org_id", "document_id", "tender_id", "title", "original_file_name", "file_name", "object_key", "mime_type", "size_bytes", "sha256", "category", "source", "description", "upload_status", "delete_status", "upload_error", "uploaded_at", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by") SELECT "id", "org_id", "document_id", "tender_id", "title", "original_file_name", "file_name", "object_key", "mime_type", "size_bytes", "sha256", "category", "source", "description", "upload_status", "delete_status", "upload_error", "uploaded_at", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by" FROM `documents`;--> statement-breakpoint
DROP TABLE `documents`;--> statement-breakpoint
ALTER TABLE `__new_documents` RENAME TO `documents`;--> statement-breakpoint
CREATE UNIQUE INDEX `docs_org_id_uq` ON `documents` (`org_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `docs_org_doc_id_uq` ON `documents` (`org_id`,`document_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `docs_object_key_uq` ON `documents` (`object_key`) WHERE "documents"."object_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `docs_active_org_created_idx` ON `documents` (`org_id`,`created_at`,`id`) WHERE "documents"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `docs_active_org_tender_idx` ON `documents` (`org_id`,`tender_id`) WHERE "documents"."deleted_at" IS NULL AND "documents"."tender_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `docs_active_org_category_idx` ON `documents` (`org_id`,`category`) WHERE "documents"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `docs_active_org_sha256_idx` ON `documents` (`org_id`,`sha256`) WHERE "documents"."deleted_at" IS NULL AND "documents"."sha256" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `docs_active_org_upload_status_idx` ON `documents` (`org_id`,`upload_status`) WHERE "documents"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `docs_pending_delete_idx` ON `documents` (`org_id`,`delete_status`) WHERE "documents"."delete_status" = 'pending_delete';--> statement-breakpoint
CREATE TABLE `__new_notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`notification_id` text NOT NULL,
	`user_id` text,
	`title` text NOT NULL,
	`message` text NOT NULL,
	`kind` text NOT NULL,
	`read` integer DEFAULT false NOT NULL,
	`tender_id` text,
	`due_date` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`org_id`,`tender_id`) REFERENCES `tenders`(`org_id`,`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "notif_kind_chk" CHECK("__new_notifications"."kind" IN ('deadline','approval','payment','agreement','work')),
	CONSTRAINT "notif_read_chk" CHECK("__new_notifications"."read" IN (0, 1))
);
--> statement-breakpoint
INSERT INTO `__new_notifications`("id", "org_id", "notification_id", "user_id", "title", "message", "kind", "read", "tender_id", "due_date", "created_at", "updated_at") SELECT "id", "org_id", "notification_id", "user_id", "title", "message", "kind", "read", "tender_id", "due_date", "created_at", "updated_at" FROM `notifications`;--> statement-breakpoint
DROP TABLE `notifications`;--> statement-breakpoint
ALTER TABLE `__new_notifications` RENAME TO `notifications`;--> statement-breakpoint
CREATE UNIQUE INDEX `notif_org_notif_id_uq` ON `notifications` (`org_id`,`notification_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `notif_org_id_uq` ON `notifications` (`org_id`,`id`);--> statement-breakpoint
CREATE INDEX `notif_org_created_idx` ON `notifications` (`org_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `notif_org_unread_idx` ON `notifications` (`org_id`,`created_at`) WHERE "notifications"."read" = 0;--> statement-breakpoint
CREATE INDEX `notif_org_kind_idx` ON `notifications` (`org_id`,`kind`);--> statement-breakpoint
CREATE INDEX `notif_org_due_idx` ON `notifications` (`org_id`,`due_date`) WHERE "notifications"."due_date" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `__new_users` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text DEFAULT 'Viewer' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`supervisor_id` text,
	`last_login_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "users_role_chk" CHECK("__new_users"."role" IN ('Administrator', 'Supervisor', 'Viewer')),
	CONSTRAINT "users_is_active_chk" CHECK("__new_users"."is_active" IN (0, 1)),
	CONSTRAINT "users_email_nonempty" CHECK(length(trim("__new_users"."email")) > 0)
);
--> statement-breakpoint
INSERT INTO `__new_users`("id", "org_id", "name", "email", "password_hash", "role", "is_active", "supervisor_id", "last_login_at", "created_at", "updated_at", "created_by", "updated_by") SELECT "id", "org_id", "name", "email", "password_hash", "role", "is_active", "supervisor_id", "last_login_at", "created_at", "updated_at", "created_by", "updated_by" FROM `users`;--> statement-breakpoint
DROP TABLE `users`;--> statement-breakpoint
ALTER TABLE `__new_users` RENAME TO `users`;--> statement-breakpoint
CREATE UNIQUE INDEX `users_org_id_uq` ON `users` (`org_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_org_email_uq` ON `users` (`org_id`,`email`);--> statement-breakpoint
CREATE INDEX `users_email_idx` ON `users` (`email`);--> statement-breakpoint
CREATE INDEX `users_org_role_idx` ON `users` (`org_id`,`role`);--> statement-breakpoint
CREATE INDEX `users_org_sup_idx` ON `users` (`org_id`,`supervisor_id`) WHERE "users"."supervisor_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `__new_sites` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`site_id` text NOT NULL,
	`name` text NOT NULL,
	`department` text NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`district` text NOT NULL,
	`taluka` text DEFAULT '' NOT NULL,
	`city` text NOT NULL,
	`state` text DEFAULT 'Gujarat' NOT NULL,
	`pin_code` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'Approved' NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`deleted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "sites_status_chk" CHECK("__new_sites"."status" IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT "sites_revision_chk" CHECK("__new_sites"."revision" >= 1)
);
--> statement-breakpoint
INSERT INTO `__new_sites`("id", "org_id", "site_id", "name", "department", "address", "district", "taluka", "city", "state", "pin_code", "description", "status", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by") SELECT "id", "org_id", "site_id", "name", "department", "address", "district", "taluka", "city", "state", "pin_code", "description", "status", "revision", "deleted_at", "created_at", "updated_at", "created_by", "updated_by" FROM `sites`;--> statement-breakpoint
DROP TABLE `sites`;--> statement-breakpoint
ALTER TABLE `__new_sites` RENAME TO `sites`;--> statement-breakpoint
CREATE UNIQUE INDEX `sites_org_id_uq` ON `sites` (`org_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `sites_org_site_id_uq` ON `sites` (`org_id`,`site_id`);--> statement-breakpoint
CREATE INDEX `sites_active_org_updated_idx` ON `sites` (`org_id`,`updated_at`,`id`) WHERE "sites"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `sites_active_org_status_idx` ON `sites` (`org_id`,`status`) WHERE "sites"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `sites_active_org_district_idx` ON `sites` (`org_id`,`district`) WHERE "sites"."deleted_at" IS NULL;--> statement-breakpoint
CREATE TABLE `__new_login_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	`window_start` text NOT NULL,
	`locked_until` text,
	`updated_at` text NOT NULL,
	CONSTRAINT "login_attempts_count_chk" CHECK("__new_login_attempts"."count" >= 0)
);
--> statement-breakpoint
INSERT INTO `__new_login_attempts`("id", "key", "count", "window_start", "locked_until", "updated_at") SELECT "id", "key", "count", "window_start", "locked_until", "updated_at" FROM `login_attempts`;--> statement-breakpoint
DROP TABLE `login_attempts`;--> statement-breakpoint
ALTER TABLE `__new_login_attempts` RENAME TO `login_attempts`;--> statement-breakpoint
CREATE UNIQUE INDEX `login_attempts_key_unique` ON `login_attempts` (`key`);--> statement-breakpoint
CREATE INDEX `login_attempts_locked_idx` ON `login_attempts` (`locked_until`) WHERE "login_attempts"."locked_until" IS NOT NULL;--> statement-breakpoint
DROP INDEX `audit_org_created_idx`;--> statement-breakpoint
DROP INDEX `audit_org_record_idx`;--> statement-breakpoint
DROP INDEX `audit_org_module_idx`;--> statement-breakpoint
CREATE INDEX `audit_org_created_idx` ON `audit_logs` (`org_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `audit_org_record_idx` ON `audit_logs` (`org_id`,`record_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `audit_org_module_idx` ON `audit_logs` (`org_id`,`module`,`created_at`);--> statement-breakpoint
ALTER TABLE `audit_logs` DROP COLUMN `updated_at`;--> statement-breakpoint
CREATE TABLE `__new_backup_history` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`backup_id` text NOT NULL,
	`kind` text NOT NULL,
	`file_name` text NOT NULL,
	`object_key` text,
	`size_bytes` integer DEFAULT 0 NOT NULL,
	`sha256` text DEFAULT '' NOT NULL,
	`record_count` integer DEFAULT 0 NOT NULL,
	`attachment_count` integer DEFAULT 0 NOT NULL,
	`schema_version` integer DEFAULT 5 NOT NULL,
	`app_version` text DEFAULT '3.0.0' NOT NULL,
	`status` text DEFAULT 'completed' NOT NULL,
	`notes` text,
	`created_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "backup_size_chk" CHECK("__new_backup_history"."size_bytes" >= 0),
	CONSTRAINT "backup_record_count_chk" CHECK("__new_backup_history"."record_count" >= 0),
	CONSTRAINT "backup_attachment_count_chk" CHECK("__new_backup_history"."attachment_count" >= 0),
	CONSTRAINT "backup_status_chk" CHECK("__new_backup_history"."status" IN ('completed','failed','in_progress'))
);
--> statement-breakpoint
INSERT INTO `__new_backup_history`("id", "org_id", "backup_id", "kind", "file_name", "object_key", "size_bytes", "sha256", "record_count", "attachment_count", "schema_version", "app_version", "status", "notes", "created_by", "created_at", "updated_at") SELECT "id", "org_id", "backup_id", "kind", "file_name", "object_key", "size_bytes", "sha256", "record_count", "attachment_count", "schema_version", "app_version", "status", "notes", "created_by", "created_at", "updated_at" FROM `backup_history`;--> statement-breakpoint
DROP TABLE `backup_history`;--> statement-breakpoint
ALTER TABLE `__new_backup_history` RENAME TO `backup_history`;--> statement-breakpoint
CREATE UNIQUE INDEX `backup_org_backup_id_uq` ON `backup_history` (`org_id`,`backup_id`);--> statement-breakpoint
CREATE INDEX `backup_org_created_idx` ON `backup_history` (`org_id`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `__new_organizations` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`state` text DEFAULT 'Gujarat' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "organizations_id_nonempty" CHECK(length(trim("__new_organizations"."id")) > 0),
	CONSTRAINT "organizations_name_nonempty" CHECK(length(trim("__new_organizations"."name")) > 0),
	CONSTRAINT "organizations_slug_nonempty" CHECK(length(trim("__new_organizations"."slug")) > 0)
);
--> statement-breakpoint
INSERT INTO `__new_organizations`("id", "name", "slug", "state", "created_at", "updated_at") SELECT "id", "name", "slug", "state", "created_at", "updated_at" FROM `organizations`;--> statement-breakpoint
DROP TABLE `organizations`;--> statement-breakpoint
ALTER TABLE `__new_organizations` RENAME TO `organizations`;--> statement-breakpoint
CREATE UNIQUE INDEX `organizations_slug_unique` ON `organizations` (`slug`);--> statement-breakpoint
CREATE TABLE `__new_migration_imports` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`batch_id` text NOT NULL,
	`entity_type` text NOT NULL,
	`legacy_id` text NOT NULL,
	`cloud_id` text NOT NULL,
	`checksum` text,
	`status` text DEFAULT 'imported' NOT NULL,
	`error_message` text,
	`imported_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "mig_status_chk" CHECK("__new_migration_imports"."status" IN ('imported','skipped','failed'))
);
--> statement-breakpoint
INSERT INTO `__new_migration_imports`("id", "org_id", "batch_id", "entity_type", "legacy_id", "cloud_id", "checksum", "status", "error_message", "imported_by", "created_at", "updated_at") SELECT "id", "org_id", "batch_id", "entity_type", "legacy_id", "cloud_id", "checksum", "status", "error_message", "imported_by", "created_at", "updated_at" FROM `migration_imports`;--> statement-breakpoint
DROP TABLE `migration_imports`;--> statement-breakpoint
ALTER TABLE `__new_migration_imports` RENAME TO `migration_imports`;--> statement-breakpoint
CREATE UNIQUE INDEX `mig_org_entity_legacy_uq` ON `migration_imports` (`org_id`,`entity_type`,`legacy_id`);--> statement-breakpoint
CREATE INDEX `mig_org_batch_idx` ON `migration_imports` (`org_id`,`batch_id`);