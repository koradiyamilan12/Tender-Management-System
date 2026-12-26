-- TenderFlow Schema Redesign & Integrity Migration (v4 -> v5)
-- Preserves all existing IDs, business identifiers, timestamps, paise amounts, and history.
-- Adds:
--   * Composite tenant-safe foreign keys (org_id, parent_id) -> parent(org_id, id)
--   * Missing FKs: work_completions.work_order_id, daily_updates.work_order_id,
--     sd_agreements.document_id, work_orders.document_id
--   * ON DELETE RESTRICT on approvals.tender_id (protects append-only history)
--   * SQLite CHECK constraints on statuses, stages, roles, booleans, money, progress, dates, revisions
--   * Unique partial index on documents.object_key (WHERE object_key IS NOT NULL)
--   * Partial active indexes (WHERE deleted_at IS NULL) with deterministic id tie-breakers
-- Drops (verified 0 non-null / pure FK-derived duplicates):
--   * supervisors.assigned_site_name
--   * bank_guarantees.tender_name
--   * payments.tender_name, payments.receipt_attachment
--   * sd_agreements.tender_name, sd_agreements.department
--   * work_orders.tender_name, work_orders.department, work_orders.site_name
--   * work_completions.site_name, work_completions.supervisor_name
--   * daily_updates.supervisor_name, daily_updates.site_name, daily_updates.work_order_number
--   * documents.drive_file_id, documents.drive_folder_id, documents.drive_web_view_link
--   * approvals.revision, approvals.updated_at (append-only)
--   * audit_logs.updated_at (append-only)

PRAGMA defer_foreign_keys = ON;
--> statement-breakpoint

-- 1. Create redesigned tables with composite FKs and CHECK constraints
CREATE TABLE `organizations_new` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`state` text DEFAULT 'Gujarat' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `organizations_id_nonempty` CHECK (length(trim(`id`)) > 0),
	CONSTRAINT `organizations_name_nonempty` CHECK (length(trim(`name`)) > 0),
	CONSTRAINT `organizations_slug_nonempty` CHECK (length(trim(`slug`)) > 0)
);
--> statement-breakpoint

CREATE TABLE `users_new` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text DEFAULT 'Viewer' NOT NULL,
	`is_active` integer DEFAULT 1 NOT NULL,
	`supervisor_id` text,
	`last_login_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `users_role_chk` CHECK (`role` IN ('Administrator', 'Supervisor', 'Viewer')),
	CONSTRAINT `users_is_active_chk` CHECK (`is_active` IN (0, 1)),
	CONSTRAINT `users_email_nonempty` CHECK (length(trim(`email`)) > 0)
);
--> statement-breakpoint

CREATE UNIQUE INDEX `users_new_org_id_uq` ON `users_new` (`org_id`, `id`);
--> statement-breakpoint

CREATE TABLE `sessions_new` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`org_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`csrf_token` text NOT NULL,
	`expires_at` text NOT NULL,
	`remember` integer DEFAULT 0 NOT NULL,
	`user_agent` text,
	`ip_hash` text,
	`created_at` text NOT NULL,
	`last_seen_at` text NOT NULL,
	FOREIGN KEY (`org_id`, `user_id`) REFERENCES `users_new`(`org_id`, `id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT `sessions_remember_chk` CHECK (`remember` IN (0, 1))
);
--> statement-breakpoint

CREATE TABLE `login_attempts_new` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	`window_start` text NOT NULL,
	`locked_until` text,
	`updated_at` text NOT NULL,
	CONSTRAINT `login_attempts_count_chk` CHECK (`count` >= 0)
);
--> statement-breakpoint

CREATE TABLE `sites_new` (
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
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `sites_status_chk` CHECK (`status` IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT `sites_revision_chk` CHECK (`revision` >= 1)
);
--> statement-breakpoint

CREATE UNIQUE INDEX `sites_new_org_id_uq` ON `sites_new` (`org_id`, `id`);
--> statement-breakpoint

CREATE TABLE `supervisors_new` (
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
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`, `assigned_site_id`) REFERENCES `sites_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `supervisors_status_chk` CHECK (`status` IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT `supervisors_revision_chk` CHECK (`revision` >= 1)
);
--> statement-breakpoint

CREATE UNIQUE INDEX `supervisors_new_org_id_uq` ON `supervisors_new` (`org_id`, `id`);
--> statement-breakpoint

CREATE TABLE `tenders_new` (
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
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`, `site_id`) REFERENCES `sites_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`, `supervisor_id`) REFERENCES `supervisors_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `tenders_amount_chk` CHECK (`amount_paise` >= 0),
	CONSTRAINT `tenders_emd_chk` CHECK (`emd_amount_paise` >= 0),
	CONSTRAINT `tenders_fee_chk` CHECK (`fee_amount_paise` >= 0),
	CONSTRAINT `tenders_sd_chk` CHECK (`security_deposit_paise` >= 0),
	CONSTRAINT `tenders_validity_chk` CHECK (`validity_days` >= 1 AND `validity_days` <= 3650),
	CONSTRAINT `tenders_status_chk` CHECK (`status` IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT `tenders_stage_chk` CHECK (`workflow_stage` IN ('Draft','Submitted','Fee / EMD Verification','Tender Approval','SD Agreement','Work Order','Work Execution','Work Completion','Closed')),
	CONSTRAINT `tenders_revision_chk` CHECK (`revision` >= 1)
);
--> statement-breakpoint

CREATE UNIQUE INDEX `tenders_new_org_id_uq` ON `tenders_new` (`org_id`, `id`);
--> statement-breakpoint

CREATE TABLE `approvals_new` (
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
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`, `tender_id`) REFERENCES `tenders_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `approvals_stage_chk` CHECK (`stage` IN ('Draft','Submitted','Fee / EMD Verification','Tender Approval','SD Agreement','Work Order','Work Execution','Work Completion','Closed')),
	CONSTRAINT `approvals_prev_status_chk` CHECK (`previous_status` IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT `approvals_new_status_chk` CHECK (`new_status` IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled'))
);
--> statement-breakpoint

CREATE TABLE `documents_new` (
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
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`, `tender_id`) REFERENCES `tenders_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `docs_size_chk` CHECK (`size_bytes` >= 0),
	CONSTRAINT `docs_source_chk` CHECK (`source` IN ('Upload','Generated')),
	CONSTRAINT `docs_upload_status_chk` CHECK (`upload_status` IN ('pending','uploading','ready','failed','missing')),
	CONSTRAINT `docs_delete_status_chk` CHECK (`delete_status` IN ('active','pending_delete','deleted')),
	CONSTRAINT `docs_revision_chk` CHECK (`revision` >= 1)
);
--> statement-breakpoint

CREATE UNIQUE INDEX `docs_new_org_id_uq` ON `documents_new` (`org_id`, `id`);
--> statement-breakpoint

CREATE TABLE `bank_guarantees_new` (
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
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`, `tender_id`) REFERENCES `tenders_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `bg_amount_chk` CHECK (`guarantee_amount_paise` >= 0),
	CONSTRAINT `bg_currency_chk` CHECK (`currency` = 'INR'),
	CONSTRAINT `bg_type_chk` CHECK (`guarantee_type` IN ('Bid Security','Performance','Advance Payment','Retention','Mobilization')),
	CONSTRAINT `bg_status_chk` CHECK (`status` IN ('Active','Expiring Soon','Expired','Released','Cancelled','Claimed')),
	CONSTRAINT `bg_confirm_chk` CHECK (`confirmation_status` IN ('Pending','Confirmed','Rejected')),
	CONSTRAINT `bg_dates_chk` CHECK (`expiry_date` >= `issue_date` AND `claim_expiry_date` >= `expiry_date`),
	CONSTRAINT `bg_revision_chk` CHECK (`revision` >= 1)
);
--> statement-breakpoint

CREATE TABLE `payments_new` (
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
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`, `tender_id`) REFERENCES `tenders_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `payments_fee_chk` CHECK (`fee_amount_paise` >= 0),
	CONSTRAINT `payments_emd_chk` CHECK (`emd_amount_paise` >= 0),
	CONSTRAINT `payments_type_chk` CHECK (`payment_type` IN ('Tender Fee','EMD','Combined')),
	CONSTRAINT `payments_status_chk` CHECK (`payment_status` IN ('Not Paid','Paid','Pending Verification','Verified','Rejected','Refunded')),
	CONSTRAINT `payments_ver_status_chk` CHECK (`verification_status` IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT `payments_revision_chk` CHECK (`revision` >= 1)
);
--> statement-breakpoint

CREATE TABLE `sd_agreements_new` (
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
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`, `tender_id`) REFERENCES `tenders_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`, `document_id`) REFERENCES `documents_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `agreements_sd_chk` CHECK (`security_deposit_paise` >= 0),
	CONSTRAINT `agreements_status_chk` CHECK (`approval_status` IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT `agreements_revision_chk` CHECK (`revision` >= 1)
);
--> statement-breakpoint

CREATE TABLE `work_orders_new` (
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
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`, `tender_id`) REFERENCES `tenders_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`, `document_id`) REFERENCES `documents_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `wo_amount_chk` CHECK (`amount_paise` >= 0),
	CONSTRAINT `wo_status_chk` CHECK (`status` IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT `wo_revision_chk` CHECK (`revision` >= 1)
);
--> statement-breakpoint

CREATE UNIQUE INDEX `wo_new_org_id_uq` ON `work_orders_new` (`org_id`, `id`);
--> statement-breakpoint

CREATE TABLE `work_completions_new` (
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
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`, `tender_id`) REFERENCES `tenders_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`, `work_order_id`) REFERENCES `work_orders_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `wc_amount_chk` CHECK (`approved_amount_paise` >= 0),
	CONSTRAINT `wc_insp_status_chk` CHECK (`inspection_status` IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT `wc_status_chk` CHECK (`status` IN ('Not Started','Draft','Pending','Under Review','Approved','Rejected','Completed','On Hold','Submitted','In Progress','Assigned','Cancelled')),
	CONSTRAINT `wc_revision_chk` CHECK (`revision` >= 1)
);
--> statement-breakpoint

CREATE TABLE `daily_updates_new` (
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
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`, `supervisor_id`) REFERENCES `supervisors_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`, `site_id`) REFERENCES `sites_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`org_id`, `work_order_id`) REFERENCES `work_orders_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `daily_progress_chk` CHECK (`progress_percent` >= 0 AND `progress_percent` <= 100),
	CONSTRAINT `daily_workers_chk` CHECK (`workers_present` >= 0),
	CONSTRAINT `daily_safety_chk` CHECK (`safety_incidents` >= 0),
	CONSTRAINT `daily_status_chk` CHECK (`status` IN ('On Track','Delayed','Blocked')),
	CONSTRAINT `daily_revision_chk` CHECK (`revision` >= 1)
);
--> statement-breakpoint

CREATE TABLE `notifications_new` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`notification_id` text NOT NULL,
	`user_id` text,
	`title` text NOT NULL,
	`message` text NOT NULL,
	`kind` text NOT NULL,
	`read` integer DEFAULT 0 NOT NULL,
	`tender_id` text,
	`due_date` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`org_id`, `tender_id`) REFERENCES `tenders_new`(`org_id`, `id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `notif_kind_chk` CHECK (`kind` IN ('deadline','approval','payment','agreement','work')),
	CONSTRAINT `notif_read_chk` CHECK (`read` IN (0, 1))
);
--> statement-breakpoint

CREATE TABLE `audit_logs_new` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`log_id` text NOT NULL,
	`action` text NOT NULL,
	`module` text NOT NULL,
	`record_id` text NOT NULL,
	`description` text NOT NULL,
	`actor_user_id` text,
	`user` text NOT NULL,
	`request_id` text,
	`previous_value` text,
	`new_value` text,
	`changed_fields_json` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint

CREATE TABLE `settings_new` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`key` text NOT NULL,
	`value_json` text NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint

CREATE TABLE `backup_history_new` (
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
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT `backup_size_chk` CHECK (`size_bytes` >= 0),
	CONSTRAINT `backup_record_count_chk` CHECK (`record_count` >= 0),
	CONSTRAINT `backup_attachment_count_chk` CHECK (`attachment_count` >= 0),
	CONSTRAINT `backup_status_chk` CHECK (`status` IN ('completed','failed','in_progress'))
);
--> statement-breakpoint

CREATE TABLE `migration_imports_new` (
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
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT `mig_status_chk` CHECK (`status` IN ('imported','skipped','failed'))
);
--> statement-breakpoint

CREATE TABLE `push_subscriptions_new` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`user_id` text,
	`endpoint` text NOT NULL,
	`expiration_time` integer,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`categories_json` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `organizations_new`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint

-- 2. Copy all existing rows in parent-first dependency order
INSERT INTO `organizations_new` (`id`, `name`, `slug`, `state`, `created_at`, `updated_at`)
SELECT `id`, `name`, `slug`, `state`, `created_at`, `updated_at` FROM `organizations`;
--> statement-breakpoint

INSERT INTO `users_new` (`id`, `org_id`, `name`, `email`, `password_hash`, `role`, `is_active`, `supervisor_id`, `last_login_at`, `created_at`, `updated_at`, `created_by`, `updated_by`)
SELECT `id`, `org_id`, `name`, `email`, `password_hash`, `role`, `is_active`, `supervisor_id`, `last_login_at`, `created_at`, `updated_at`, `created_by`, `updated_by` FROM `users`;
--> statement-breakpoint

INSERT INTO `sessions_new` (`id`, `user_id`, `org_id`, `token_hash`, `csrf_token`, `expires_at`, `remember`, `user_agent`, `ip_hash`, `created_at`, `last_seen_at`)
SELECT `id`, `user_id`, `org_id`, `token_hash`, `csrf_token`, `expires_at`, `remember`, `user_agent`, `ip_hash`, `created_at`, `last_seen_at` FROM `sessions`;
--> statement-breakpoint

INSERT INTO `login_attempts_new` (`id`, `key`, `count`, `window_start`, `locked_until`, `updated_at`)
SELECT `id`, `key`, `count`, `window_start`, `locked_until`, `updated_at` FROM `login_attempts`;
--> statement-breakpoint

INSERT INTO `sites_new` (`id`, `org_id`, `site_id`, `name`, `department`, `address`, `district`, `taluka`, `city`, `state`, `pin_code`, `description`, `status`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by`)
SELECT `id`, `org_id`, `site_id`, `name`, `department`, `address`, `district`, `taluka`, `city`, `state`, `pin_code`, `description`, `status`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by` FROM `sites`;
--> statement-breakpoint

INSERT INTO `supervisors_new` (`id`, `org_id`, `supervisor_id`, `name`, `mobile`, `email`, `designation`, `assigned_site_id`, `joining_date`, `status`, `remarks`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by`)
SELECT `id`, `org_id`, `supervisor_id`, `name`, `mobile`, `email`, `designation`, `assigned_site_id`, `joining_date`, `status`, `remarks`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by` FROM `supervisors`;
--> statement-breakpoint

INSERT INTO `tenders_new` (`id`, `org_id`, `tender_id`, `tender_number`, `name`, `reference_number`, `department`, `organization`, `category`, `tender_type`, `description`, `application_date`, `submission_deadline`, `opening_date`, `amount_paise`, `emd_amount_paise`, `fee_amount_paise`, `security_deposit_paise`, `validity_days`, `payment_mode`, `financial_remarks`, `site_id`, `site_name`, `site_address`, `district`, `taluka`, `city`, `state`, `pin_code`, `supervisor_id`, `supervisor_name`, `site_contact`, `assigned_employee`, `notes`, `internal_remarks`, `status`, `workflow_stage`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by`)
SELECT `id`, `org_id`, `tender_id`, `tender_number`, `name`, `reference_number`, `department`, `organization`, `category`, `tender_type`, `description`, `application_date`, `submission_deadline`, `opening_date`, `amount_paise`, `emd_amount_paise`, `fee_amount_paise`, `security_deposit_paise`, `validity_days`, `payment_mode`, `financial_remarks`, `site_id`, `site_name`, `site_address`, `district`, `taluka`, `city`, `state`, `pin_code`, `supervisor_id`, `supervisor_name`, `site_contact`, `assigned_employee`, `notes`, `internal_remarks`, `status`, `workflow_stage`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by` FROM `tenders`;
--> statement-breakpoint

INSERT INTO `approvals_new` (`id`, `org_id`, `tender_id`, `stage`, `previous_status`, `new_status`, `changed_by_user_id`, `changed_by`, `remarks`, `supporting_document`, `rejection_reason`, `created_at`)
SELECT `id`, `org_id`, `tender_id`, `stage`, `previous_status`, `new_status`, `changed_by_user_id`, `changed_by`, `remarks`, `supporting_document`, `rejection_reason`, `created_at` FROM `approvals`;
--> statement-breakpoint

INSERT INTO `documents_new` (`id`, `org_id`, `document_id`, `tender_id`, `title`, `original_file_name`, `file_name`, `object_key`, `mime_type`, `size_bytes`, `sha256`, `category`, `source`, `description`, `upload_status`, `delete_status`, `upload_error`, `uploaded_at`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by`)
SELECT `id`, `org_id`, `document_id`, `tender_id`, `title`, `original_file_name`, `file_name`, `object_key`, `mime_type`, `size_bytes`, `sha256`, `category`, `source`, `description`, `upload_status`, `delete_status`, `upload_error`, `uploaded_at`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by` FROM `documents`;
--> statement-breakpoint

INSERT INTO `bank_guarantees_new` (`id`, `org_id`, `guarantee_id`, `guarantee_number`, `tender_id`, `guarantee_type`, `beneficiary`, `applicant`, `issuing_bank`, `bank_branch`, `guarantee_amount_paise`, `currency`, `issue_date`, `expiry_date`, `claim_expiry_date`, `status`, `confirmation_status`, `remarks`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by`)
SELECT `id`, `org_id`, `guarantee_id`, `guarantee_number`, `tender_id`, `guarantee_type`, `beneficiary`, `applicant`, `issuing_bank`, `bank_branch`, `guarantee_amount_paise`, `currency`, `issue_date`, `expiry_date`, `claim_expiry_date`, `status`, `confirmation_status`, `remarks`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by` FROM `bank_guarantees`;
--> statement-breakpoint

INSERT INTO `payments_new` (`id`, `org_id`, `payment_id`, `tender_id`, `fee_amount_paise`, `emd_amount_paise`, `payment_type`, `payment_mode`, `transaction_number`, `receipt_number`, `payment_date`, `bank_name`, `payment_status`, `verification_status`, `verified_by`, `verified_by_user_id`, `verification_date`, `remarks`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by`)
SELECT `id`, `org_id`, `payment_id`, `tender_id`, `fee_amount_paise`, `emd_amount_paise`, `payment_type`, `payment_mode`, `transaction_number`, `receipt_number`, `payment_date`, `bank_name`, `payment_status`, `verification_status`, `verified_by`, `verified_by_user_id`, `verification_date`, `remarks`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by` FROM `payments`;
--> statement-breakpoint

INSERT INTO `sd_agreements_new` (`id`, `org_id`, `agreement_id`, `tender_id`, `agreement_number`, `agreement_date`, `security_deposit_paise`, `start_date`, `end_date`, `contractor_name`, `approval_status`, `remarks`, `document_id`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by`)
SELECT `id`, `org_id`, `agreement_id`, `tender_id`, `agreement_number`, `agreement_date`, `security_deposit_paise`, `start_date`, `end_date`, `contractor_name`, `approval_status`, `remarks`, `document_id`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by` FROM `sd_agreements`;
--> statement-breakpoint

INSERT INTO `work_orders_new` (`id`, `org_id`, `work_order_id`, `work_order_number`, `tender_id`, `contractor_name`, `order_date`, `start_date`, `expected_completion_date`, `amount_paise`, `description`, `supervisor_name`, `status`, `remarks`, `document_id`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by`)
SELECT `id`, `org_id`, `work_order_id`, `work_order_number`, `tender_id`, `contractor_name`, `order_date`, `start_date`, `expected_completion_date`, `amount_paise`, `description`, `supervisor_name`, `status`, `remarks`, `document_id`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by` FROM `work_orders`;
--> statement-breakpoint

INSERT INTO `work_completions_new` (`id`, `org_id`, `completion_id`, `tender_id`, `work_order_id`, `work_start_date`, `actual_completion_date`, `approved_amount_paise`, `description`, `inspection_date`, `inspection_status`, `certificate_number`, `certificate_date`, `status`, `remarks`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by`)
SELECT `id`, `org_id`, `completion_id`, `tender_id`, `work_order_id`, `work_start_date`, `actual_completion_date`, `approved_amount_paise`, `description`, `inspection_date`, `inspection_status`, `certificate_number`, `certificate_date`, `status`, `remarks`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by` FROM `work_completions`;
--> statement-breakpoint

INSERT INTO `daily_updates_new` (`id`, `org_id`, `report_id`, `report_date`, `supervisor_id`, `site_id`, `work_order_id`, `work_completed`, `progress_percent`, `workers_present`, `materials_used`, `issues`, `next_day_plan`, `safety_incidents`, `status`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by`)
SELECT `id`, `org_id`, `report_id`, `report_date`, `supervisor_id`, `site_id`, `work_order_id`, `work_completed`, `progress_percent`, `workers_present`, `materials_used`, `issues`, `next_day_plan`, `safety_incidents`, `status`, `revision`, `deleted_at`, `created_at`, `updated_at`, `created_by`, `updated_by` FROM `daily_updates`;
--> statement-breakpoint

INSERT INTO `notifications_new` (`id`, `org_id`, `notification_id`, `user_id`, `title`, `message`, `kind`, `read`, `tender_id`, `due_date`, `created_at`, `updated_at`)
SELECT `id`, `org_id`, `notification_id`, `user_id`, `title`, `message`, `kind`, `read`, `tender_id`, `due_date`, `created_at`, `updated_at` FROM `notifications`;
--> statement-breakpoint

INSERT INTO `audit_logs_new` (`id`, `org_id`, `log_id`, `action`, `module`, `record_id`, `description`, `actor_user_id`, `user`, `request_id`, `previous_value`, `new_value`, `changed_fields_json`, `created_at`)
SELECT `id`, `org_id`, `log_id`, `action`, `module`, `record_id`, `description`, `actor_user_id`, `user`, `request_id`, `previous_value`, `new_value`, `changed_fields_json`, `created_at` FROM `audit_logs`;
--> statement-breakpoint

INSERT INTO `settings_new` (`id`, `org_id`, `key`, `value_json`, `updated_at`, `updated_by`)
SELECT `id`, `org_id`, `key`, `value_json`, `updated_at`, `updated_by` FROM `settings`;
--> statement-breakpoint

INSERT INTO `backup_history_new` (`id`, `org_id`, `backup_id`, `kind`, `file_name`, `object_key`, `size_bytes`, `sha256`, `record_count`, `attachment_count`, `schema_version`, `app_version`, `status`, `notes`, `created_by`, `created_at`, `updated_at`)
SELECT `id`, `org_id`, `backup_id`, `kind`, `file_name`, `object_key`, `size_bytes`, `sha256`, `record_count`, `attachment_count`, `schema_version`, `app_version`, `status`, `notes`, `created_by`, `created_at`, `updated_at` FROM `backup_history`;
--> statement-breakpoint

INSERT INTO `migration_imports_new` (`id`, `org_id`, `batch_id`, `entity_type`, `legacy_id`, `cloud_id`, `checksum`, `status`, `error_message`, `imported_by`, `created_at`, `updated_at`)
SELECT `id`, `org_id`, `batch_id`, `entity_type`, `legacy_id`, `cloud_id`, `checksum`, `status`, `error_message`, `imported_by`, `created_at`, `updated_at` FROM `migration_imports`;
--> statement-breakpoint

INSERT INTO `push_subscriptions_new` (`id`, `org_id`, `user_id`, `endpoint`, `expiration_time`, `p256dh`, `auth`, `categories_json`, `created_at`, `updated_at`)
SELECT `id`, `org_id`, `user_id`, `endpoint`, `expiration_time`, `p256dh`, `auth`, `categories_json`, `created_at`, `updated_at` FROM `push_subscriptions`;
--> statement-breakpoint

-- 3. Drop old tables in reverse dependency order
DROP TABLE `push_subscriptions`;
--> statement-breakpoint
DROP TABLE `migration_imports`;
--> statement-breakpoint
DROP TABLE `backup_history`;
--> statement-breakpoint
DROP TABLE `settings`;
--> statement-breakpoint
DROP TABLE `audit_logs`;
--> statement-breakpoint
DROP TABLE `notifications`;
--> statement-breakpoint
DROP TABLE `daily_updates`;
--> statement-breakpoint
DROP TABLE `work_completions`;
--> statement-breakpoint
DROP TABLE `work_orders`;
--> statement-breakpoint
DROP TABLE `sd_agreements`;
--> statement-breakpoint
DROP TABLE `payments`;
--> statement-breakpoint
DROP TABLE `bank_guarantees`;
--> statement-breakpoint
DROP TABLE `documents`;
--> statement-breakpoint
DROP TABLE `approvals`;
--> statement-breakpoint
DROP TABLE `tenders`;
--> statement-breakpoint
DROP TABLE `supervisors`;
--> statement-breakpoint
DROP TABLE `sites`;
--> statement-breakpoint
DROP TABLE `login_attempts`;
--> statement-breakpoint
DROP TABLE `sessions`;
--> statement-breakpoint
DROP TABLE `users`;
--> statement-breakpoint
DROP TABLE `organizations`;
--> statement-breakpoint

-- 4. Rename rebuilt tables into place in parent-first order
ALTER TABLE `organizations_new` RENAME TO `organizations`;
--> statement-breakpoint
ALTER TABLE `users_new` RENAME TO `users`;
--> statement-breakpoint
ALTER TABLE `sessions_new` RENAME TO `sessions`;
--> statement-breakpoint
ALTER TABLE `login_attempts_new` RENAME TO `login_attempts`;
--> statement-breakpoint
ALTER TABLE `sites_new` RENAME TO `sites`;
--> statement-breakpoint
ALTER TABLE `supervisors_new` RENAME TO `supervisors`;
--> statement-breakpoint
ALTER TABLE `tenders_new` RENAME TO `tenders`;
--> statement-breakpoint
ALTER TABLE `approvals_new` RENAME TO `approvals`;
--> statement-breakpoint
ALTER TABLE `documents_new` RENAME TO `documents`;
--> statement-breakpoint
ALTER TABLE `bank_guarantees_new` RENAME TO `bank_guarantees`;
--> statement-breakpoint
ALTER TABLE `payments_new` RENAME TO `payments`;
--> statement-breakpoint
ALTER TABLE `sd_agreements_new` RENAME TO `sd_agreements`;
--> statement-breakpoint
ALTER TABLE `work_orders_new` RENAME TO `work_orders`;
--> statement-breakpoint
ALTER TABLE `work_completions_new` RENAME TO `work_completions`;
--> statement-breakpoint
ALTER TABLE `daily_updates_new` RENAME TO `daily_updates`;
--> statement-breakpoint
ALTER TABLE `notifications_new` RENAME TO `notifications`;
--> statement-breakpoint
ALTER TABLE `audit_logs_new` RENAME TO `audit_logs`;
--> statement-breakpoint
ALTER TABLE `settings_new` RENAME TO `settings`;
--> statement-breakpoint
ALTER TABLE `backup_history_new` RENAME TO `backup_history`;
--> statement-breakpoint
ALTER TABLE `migration_imports_new` RENAME TO `migration_imports`;
--> statement-breakpoint
ALTER TABLE `push_subscriptions_new` RENAME TO `push_subscriptions`;
--> statement-breakpoint

-- 5. Replace temporary unique indexes with final names + create optimal partial & composite indexes
DROP INDEX `users_new_org_id_uq`;
--> statement-breakpoint
DROP INDEX `sites_new_org_id_uq`;
--> statement-breakpoint
DROP INDEX `supervisors_new_org_id_uq`;
--> statement-breakpoint
DROP INDEX `tenders_new_org_id_uq`;
--> statement-breakpoint
DROP INDEX `docs_new_org_id_uq`;
--> statement-breakpoint
DROP INDEX `wo_new_org_id_uq`;
--> statement-breakpoint

-- organizations
CREATE UNIQUE INDEX `organizations_slug_unique` ON `organizations` (`slug`);
--> statement-breakpoint

-- users
CREATE UNIQUE INDEX `users_org_id_uq` ON `users` (`org_id`, `id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_org_email_uq` ON `users` (`org_id`, `email`);
--> statement-breakpoint
CREATE INDEX `users_email_idx` ON `users` (`email`);
--> statement-breakpoint
CREATE INDEX `users_org_role_idx` ON `users` (`org_id`, `role`);
--> statement-breakpoint
CREATE INDEX `users_org_sup_idx` ON `users` (`org_id`, `supervisor_id`) WHERE `supervisor_id` IS NOT NULL;
--> statement-breakpoint

-- sessions
CREATE UNIQUE INDEX `sessions_token_hash_unique` ON `sessions` (`token_hash`);
--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);
--> statement-breakpoint
CREATE INDEX `sessions_expires_idx` ON `sessions` (`expires_at`);
--> statement-breakpoint

-- login_attempts
CREATE UNIQUE INDEX `login_attempts_key_unique` ON `login_attempts` (`key`);
--> statement-breakpoint
CREATE INDEX `login_attempts_locked_idx` ON `login_attempts` (`locked_until`) WHERE `locked_until` IS NOT NULL;
--> statement-breakpoint

-- sites
CREATE UNIQUE INDEX `sites_org_id_uq` ON `sites` (`org_id`, `id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `sites_org_site_id_uq` ON `sites` (`org_id`, `site_id`);
--> statement-breakpoint
CREATE INDEX `sites_active_org_updated_idx` ON `sites` (`org_id`, `updated_at`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `sites_active_org_status_idx` ON `sites` (`org_id`, `status`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `sites_active_org_district_idx` ON `sites` (`org_id`, `district`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint

-- supervisors
CREATE UNIQUE INDEX `supervisors_org_id_uq` ON `supervisors` (`org_id`, `id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `supervisors_org_sup_id_uq` ON `supervisors` (`org_id`, `supervisor_id`);
--> statement-breakpoint
CREATE INDEX `supervisors_active_org_updated_idx` ON `supervisors` (`org_id`, `updated_at`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `supervisors_active_org_site_idx` ON `supervisors` (`org_id`, `assigned_site_id`) WHERE `deleted_at` IS NULL AND `assigned_site_id` IS NOT NULL;
--> statement-breakpoint
CREATE INDEX `supervisors_active_org_status_idx` ON `supervisors` (`org_id`, `status`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint

-- tenders
CREATE UNIQUE INDEX `tenders_org_id_uq` ON `tenders` (`org_id`, `id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `tenders_org_tender_id_uq` ON `tenders` (`org_id`, `tender_id`);
--> statement-breakpoint
CREATE INDEX `tenders_active_org_updated_idx` ON `tenders` (`org_id`, `updated_at`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `tenders_active_org_status_deadline_idx` ON `tenders` (`org_id`, `status`, `submission_deadline`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `tenders_active_org_deadline_idx` ON `tenders` (`org_id`, `submission_deadline`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `tenders_active_org_stage_idx` ON `tenders` (`org_id`, `workflow_stage`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `tenders_active_org_dept_idx` ON `tenders` (`org_id`, `department`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `tenders_active_org_app_date_idx` ON `tenders` (`org_id`, `application_date`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `tenders_active_org_amount_idx` ON `tenders` (`org_id`, `amount_paise`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `tenders_active_org_sup_idx` ON `tenders` (`org_id`, `supervisor_id`, `updated_at`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `tenders_active_org_site_idx` ON `tenders` (`org_id`, `site_id`) WHERE `deleted_at` IS NULL AND `site_id` IS NOT NULL;
--> statement-breakpoint

-- approvals
CREATE INDEX `approvals_org_tender_created_idx` ON `approvals` (`org_id`, `tender_id`, `created_at`, `id`);
--> statement-breakpoint
CREATE INDEX `approvals_org_status_idx` ON `approvals` (`org_id`, `new_status`);
--> statement-breakpoint
CREATE INDEX `approvals_org_created_idx` ON `approvals` (`org_id`, `created_at`, `id`);
--> statement-breakpoint

-- documents
CREATE UNIQUE INDEX `docs_org_id_uq` ON `documents` (`org_id`, `id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `docs_org_doc_id_uq` ON `documents` (`org_id`, `document_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `docs_object_key_uq` ON `documents` (`object_key`) WHERE `object_key` IS NOT NULL;
--> statement-breakpoint
CREATE INDEX `docs_active_org_created_idx` ON `documents` (`org_id`, `created_at`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `docs_active_org_tender_idx` ON `documents` (`org_id`, `tender_id`) WHERE `deleted_at` IS NULL AND `tender_id` IS NOT NULL;
--> statement-breakpoint
CREATE INDEX `docs_active_org_category_idx` ON `documents` (`org_id`, `category`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `docs_active_org_sha256_idx` ON `documents` (`org_id`, `sha256`) WHERE `deleted_at` IS NULL AND `sha256` IS NOT NULL;
--> statement-breakpoint
CREATE INDEX `docs_active_org_upload_status_idx` ON `documents` (`org_id`, `upload_status`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `docs_pending_delete_idx` ON `documents` (`org_id`, `delete_status`) WHERE `delete_status` = 'pending_delete';
--> statement-breakpoint

-- bank_guarantees
CREATE UNIQUE INDEX `bg_org_guarantee_id_uq` ON `bank_guarantees` (`org_id`, `guarantee_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `bg_org_guarantee_num_uq` ON `bank_guarantees` (`org_id`, `guarantee_number`);
--> statement-breakpoint
CREATE INDEX `bg_active_org_updated_idx` ON `bank_guarantees` (`org_id`, `updated_at`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `bg_active_org_tender_idx` ON `bank_guarantees` (`org_id`, `tender_id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `bg_active_org_status_idx` ON `bank_guarantees` (`org_id`, `status`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `bg_active_org_expiry_idx` ON `bank_guarantees` (`org_id`, `expiry_date`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint

-- payments
CREATE UNIQUE INDEX `payments_org_payment_id_uq` ON `payments` (`org_id`, `payment_id`);
--> statement-breakpoint
CREATE INDEX `payments_active_org_updated_idx` ON `payments` (`org_id`, `updated_at`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `payments_active_org_tender_idx` ON `payments` (`org_id`, `tender_id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `payments_active_org_status_idx` ON `payments` (`org_id`, `payment_status`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `payments_active_org_ver_idx` ON `payments` (`org_id`, `verification_status`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `payments_active_org_date_idx` ON `payments` (`org_id`, `payment_date`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint

-- sd_agreements
CREATE UNIQUE INDEX `agreements_org_agreement_id_uq` ON `sd_agreements` (`org_id`, `agreement_id`);
--> statement-breakpoint
CREATE INDEX `agreements_active_org_updated_idx` ON `sd_agreements` (`org_id`, `updated_at`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `agreements_active_org_tender_idx` ON `sd_agreements` (`org_id`, `tender_id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `agreements_active_org_status_idx` ON `sd_agreements` (`org_id`, `approval_status`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `agreements_active_org_end_idx` ON `sd_agreements` (`org_id`, `end_date`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `agreements_active_org_doc_idx` ON `sd_agreements` (`org_id`, `document_id`) WHERE `deleted_at` IS NULL AND `document_id` IS NOT NULL;
--> statement-breakpoint

-- work_orders
CREATE UNIQUE INDEX `wo_org_id_uq` ON `work_orders` (`org_id`, `id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `wo_org_wo_id_uq` ON `work_orders` (`org_id`, `work_order_id`);
--> statement-breakpoint
CREATE INDEX `wo_active_org_updated_idx` ON `work_orders` (`org_id`, `updated_at`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `wo_active_org_tender_idx` ON `work_orders` (`org_id`, `tender_id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `wo_active_org_status_idx` ON `work_orders` (`org_id`, `status`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `wo_active_org_due_idx` ON `work_orders` (`org_id`, `expected_completion_date`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `wo_active_org_doc_idx` ON `work_orders` (`org_id`, `document_id`) WHERE `deleted_at` IS NULL AND `document_id` IS NOT NULL;
--> statement-breakpoint

-- work_completions
CREATE UNIQUE INDEX `wc_org_completion_id_uq` ON `work_completions` (`org_id`, `completion_id`);
--> statement-breakpoint
CREATE INDEX `wc_active_org_updated_idx` ON `work_completions` (`org_id`, `updated_at`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `wc_active_org_tender_idx` ON `work_completions` (`org_id`, `tender_id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `wc_active_org_wo_idx` ON `work_completions` (`org_id`, `work_order_id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `wc_active_org_insp_idx` ON `work_completions` (`org_id`, `inspection_status`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint

-- daily_updates
CREATE UNIQUE INDEX `daily_org_report_id_uq` ON `daily_updates` (`org_id`, `report_id`);
--> statement-breakpoint
CREATE INDEX `daily_active_org_date_idx` ON `daily_updates` (`org_id`, `report_date`, `created_at`, `id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `daily_active_org_sup_idx` ON `daily_updates` (`org_id`, `supervisor_id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `daily_active_org_site_idx` ON `daily_updates` (`org_id`, `site_id`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint
CREATE INDEX `daily_active_org_wo_idx` ON `daily_updates` (`org_id`, `work_order_id`) WHERE `deleted_at` IS NULL AND `work_order_id` IS NOT NULL;
--> statement-breakpoint
CREATE INDEX `daily_active_org_status_idx` ON `daily_updates` (`org_id`, `status`) WHERE `deleted_at` IS NULL;
--> statement-breakpoint

-- notifications
CREATE UNIQUE INDEX `notif_org_notif_id_uq` ON `notifications` (`org_id`, `notification_id`);
--> statement-breakpoint
CREATE INDEX `notif_org_created_idx` ON `notifications` (`org_id`, `created_at`, `id`);
--> statement-breakpoint
CREATE INDEX `notif_org_unread_idx` ON `notifications` (`org_id`, `created_at`) WHERE `read` = 0;
--> statement-breakpoint
CREATE INDEX `notif_org_kind_idx` ON `notifications` (`org_id`, `kind`);
--> statement-breakpoint
CREATE INDEX `notif_org_due_idx` ON `notifications` (`org_id`, `due_date`) WHERE `due_date` IS NOT NULL;
--> statement-breakpoint

-- audit_logs
CREATE INDEX `audit_org_created_idx` ON `audit_logs` (`org_id`, `created_at`, `id`);
--> statement-breakpoint
CREATE INDEX `audit_org_record_idx` ON `audit_logs` (`org_id`, `record_id`, `created_at`);
--> statement-breakpoint
CREATE INDEX `audit_org_module_idx` ON `audit_logs` (`org_id`, `module`, `created_at`);
--> statement-breakpoint

-- settings
CREATE UNIQUE INDEX `settings_org_key_uq` ON `settings` (`org_id`, `key`);
--> statement-breakpoint

-- backup_history
CREATE UNIQUE INDEX `backup_org_backup_id_uq` ON `backup_history` (`org_id`, `backup_id`);
--> statement-breakpoint
CREATE INDEX `backup_org_created_idx` ON `backup_history` (`org_id`, `created_at`, `id`);
--> statement-breakpoint

-- migration_imports
CREATE UNIQUE INDEX `mig_org_entity_legacy_uq` ON `migration_imports` (`org_id`, `entity_type`, `legacy_id`);
--> statement-breakpoint
CREATE INDEX `mig_org_batch_idx` ON `migration_imports` (`org_id`, `batch_id`);
--> statement-breakpoint

-- push_subscriptions
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);
--> statement-breakpoint
CREATE INDEX `push_org_user_idx` ON `push_subscriptions` (`org_id`, `user_id`);
