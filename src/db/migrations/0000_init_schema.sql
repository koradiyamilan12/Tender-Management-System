CREATE TABLE `login_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	`window_start` text NOT NULL,
	`locked_until` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `login_attempts_key_unique` ON `login_attempts` (`key`);--> statement-breakpoint
CREATE INDEX `login_attempts_locked_idx` ON `login_attempts` (`locked_until`);--> statement-breakpoint
CREATE TABLE `organizations` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`state` text DEFAULT 'Gujarat' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `organizations_slug_unique` ON `organizations` (`slug`);--> statement-breakpoint
CREATE TABLE `sessions` (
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
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_token_hash_unique` ON `sessions` (`token_hash`);--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `sessions_expires_idx` ON `sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text DEFAULT 'Viewer' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`supervisor_id` text,
	`is_demo` integer DEFAULT false NOT NULL,
	`last_login_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_org_email_uq` ON `users` (`org_id`,`email`);--> statement-breakpoint
CREATE INDEX `users_email_idx` ON `users` (`email`);--> statement-breakpoint
CREATE INDEX `users_role_idx` ON `users` (`org_id`,`role`);--> statement-breakpoint
CREATE TABLE `approvals` (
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
	`revision` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`tender_id`) REFERENCES `tenders`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `approvals_org_tender_idx` ON `approvals` (`org_id`,`tender_id`);--> statement-breakpoint
CREATE INDEX `approvals_org_status_idx` ON `approvals` (`org_id`,`new_status`);--> statement-breakpoint
CREATE INDEX `approvals_org_created_idx` ON `approvals` (`org_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `sites` (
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
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sites_org_site_id_uq` ON `sites` (`org_id`,`site_id`);--> statement-breakpoint
CREATE INDEX `sites_org_status_idx` ON `sites` (`org_id`,`status`);--> statement-breakpoint
CREATE INDEX `sites_org_district_idx` ON `sites` (`org_id`,`district`);--> statement-breakpoint
CREATE INDEX `sites_org_updated_idx` ON `sites` (`org_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `supervisors` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`supervisor_id` text NOT NULL,
	`name` text NOT NULL,
	`mobile` text NOT NULL,
	`email` text NOT NULL,
	`designation` text DEFAULT 'Site Supervisor' NOT NULL,
	`assigned_site_id` text,
	`assigned_site_name` text,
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
	FOREIGN KEY (`assigned_site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supervisors_org_sup_id_uq` ON `supervisors` (`org_id`,`supervisor_id`);--> statement-breakpoint
CREATE INDEX `supervisors_org_site_idx` ON `supervisors` (`org_id`,`assigned_site_id`);--> statement-breakpoint
CREATE INDEX `supervisors_org_status_idx` ON `supervisors` (`org_id`,`status`);--> statement-breakpoint
CREATE INDEX `supervisors_org_updated_idx` ON `supervisors` (`org_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `tenders` (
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
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`supervisor_id`) REFERENCES `supervisors`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tenders_org_tender_id_uq` ON `tenders` (`org_id`,`tender_id`);--> statement-breakpoint
CREATE INDEX `tenders_org_status_idx` ON `tenders` (`org_id`,`status`);--> statement-breakpoint
CREATE INDEX `tenders_org_stage_idx` ON `tenders` (`org_id`,`workflow_stage`);--> statement-breakpoint
CREATE INDEX `tenders_org_dept_idx` ON `tenders` (`org_id`,`department`);--> statement-breakpoint
CREATE INDEX `tenders_org_deadline_idx` ON `tenders` (`org_id`,`submission_deadline`);--> statement-breakpoint
CREATE INDEX `tenders_org_app_date_idx` ON `tenders` (`org_id`,`application_date`);--> statement-breakpoint
CREATE INDEX `tenders_org_amount_idx` ON `tenders` (`org_id`,`amount_paise`);--> statement-breakpoint
CREATE INDEX `tenders_org_sup_idx` ON `tenders` (`org_id`,`supervisor_id`);--> statement-breakpoint
CREATE INDEX `tenders_org_site_idx` ON `tenders` (`org_id`,`site_id`);--> statement-breakpoint
CREATE INDEX `tenders_org_updated_idx` ON `tenders` (`org_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `bank_guarantees` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`guarantee_id` text NOT NULL,
	`guarantee_number` text NOT NULL,
	`tender_id` text NOT NULL,
	`tender_name` text NOT NULL,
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
	FOREIGN KEY (`tender_id`) REFERENCES `tenders`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bg_org_guarantee_id_uq` ON `bank_guarantees` (`org_id`,`guarantee_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `bg_org_guarantee_num_uq` ON `bank_guarantees` (`org_id`,`guarantee_number`);--> statement-breakpoint
CREATE INDEX `bg_org_tender_idx` ON `bank_guarantees` (`org_id`,`tender_id`);--> statement-breakpoint
CREATE INDEX `bg_org_status_idx` ON `bank_guarantees` (`org_id`,`status`);--> statement-breakpoint
CREATE INDEX `bg_org_expiry_idx` ON `bank_guarantees` (`org_id`,`expiry_date`);--> statement-breakpoint
CREATE INDEX `bg_org_updated_idx` ON `bank_guarantees` (`org_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `daily_updates` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`report_id` text NOT NULL,
	`report_date` text NOT NULL,
	`supervisor_id` text NOT NULL,
	`supervisor_name` text NOT NULL,
	`site_id` text NOT NULL,
	`site_name` text NOT NULL,
	`work_order_id` text,
	`work_order_number` text,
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
	FOREIGN KEY (`supervisor_id`) REFERENCES `supervisors`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `daily_org_report_id_uq` ON `daily_updates` (`org_id`,`report_id`);--> statement-breakpoint
CREATE INDEX `daily_org_date_idx` ON `daily_updates` (`org_id`,`report_date`);--> statement-breakpoint
CREATE INDEX `daily_org_sup_idx` ON `daily_updates` (`org_id`,`supervisor_id`);--> statement-breakpoint
CREATE INDEX `daily_org_site_idx` ON `daily_updates` (`org_id`,`site_id`);--> statement-breakpoint
CREATE INDEX `daily_org_status_idx` ON `daily_updates` (`org_id`,`status`);--> statement-breakpoint
CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`payment_id` text NOT NULL,
	`tender_id` text NOT NULL,
	`tender_name` text NOT NULL,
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
	`receipt_attachment` text,
	`revision` integer DEFAULT 1 NOT NULL,
	`deleted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`tender_id`) REFERENCES `tenders`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payments_org_payment_id_uq` ON `payments` (`org_id`,`payment_id`);--> statement-breakpoint
CREATE INDEX `payments_org_tender_idx` ON `payments` (`org_id`,`tender_id`);--> statement-breakpoint
CREATE INDEX `payments_org_status_idx` ON `payments` (`org_id`,`payment_status`);--> statement-breakpoint
CREATE INDEX `payments_org_ver_idx` ON `payments` (`org_id`,`verification_status`);--> statement-breakpoint
CREATE INDEX `payments_org_date_idx` ON `payments` (`org_id`,`payment_date`);--> statement-breakpoint
CREATE INDEX `payments_org_updated_idx` ON `payments` (`org_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `sd_agreements` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`agreement_id` text NOT NULL,
	`tender_id` text NOT NULL,
	`tender_name` text NOT NULL,
	`agreement_number` text NOT NULL,
	`agreement_date` text NOT NULL,
	`security_deposit_paise` integer DEFAULT 0 NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`contractor_name` text NOT NULL,
	`department` text DEFAULT '' NOT NULL,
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
	FOREIGN KEY (`tender_id`) REFERENCES `tenders`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agreements_org_agreement_id_uq` ON `sd_agreements` (`org_id`,`agreement_id`);--> statement-breakpoint
CREATE INDEX `agreements_org_tender_idx` ON `sd_agreements` (`org_id`,`tender_id`);--> statement-breakpoint
CREATE INDEX `agreements_org_status_idx` ON `sd_agreements` (`org_id`,`approval_status`);--> statement-breakpoint
CREATE INDEX `agreements_org_end_idx` ON `sd_agreements` (`org_id`,`end_date`);--> statement-breakpoint
CREATE INDEX `agreements_org_updated_idx` ON `sd_agreements` (`org_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `work_completions` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`completion_id` text NOT NULL,
	`tender_id` text NOT NULL,
	`work_order_id` text NOT NULL,
	`site_name` text DEFAULT '' NOT NULL,
	`supervisor_name` text DEFAULT '' NOT NULL,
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
	FOREIGN KEY (`tender_id`) REFERENCES `tenders`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `wc_org_completion_id_uq` ON `work_completions` (`org_id`,`completion_id`);--> statement-breakpoint
CREATE INDEX `wc_org_tender_idx` ON `work_completions` (`org_id`,`tender_id`);--> statement-breakpoint
CREATE INDEX `wc_org_wo_idx` ON `work_completions` (`org_id`,`work_order_id`);--> statement-breakpoint
CREATE INDEX `wc_org_insp_idx` ON `work_completions` (`org_id`,`inspection_status`);--> statement-breakpoint
CREATE INDEX `wc_org_updated_idx` ON `work_completions` (`org_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `work_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`work_order_id` text NOT NULL,
	`work_order_number` text NOT NULL,
	`tender_id` text NOT NULL,
	`tender_name` text NOT NULL,
	`department` text DEFAULT '' NOT NULL,
	`site_name` text DEFAULT '' NOT NULL,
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
	FOREIGN KEY (`tender_id`) REFERENCES `tenders`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `wo_org_wo_id_uq` ON `work_orders` (`org_id`,`work_order_id`);--> statement-breakpoint
CREATE INDEX `wo_org_tender_idx` ON `work_orders` (`org_id`,`tender_id`);--> statement-breakpoint
CREATE INDEX `wo_org_status_idx` ON `work_orders` (`org_id`,`status`);--> statement-breakpoint
CREATE INDEX `wo_org_due_idx` ON `work_orders` (`org_id`,`expected_completion_date`);--> statement-breakpoint
CREATE INDEX `wo_org_updated_idx` ON `work_orders` (`org_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `audit_logs` (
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
	`updated_at` text NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `audit_org_created_idx` ON `audit_logs` (`org_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `audit_org_record_idx` ON `audit_logs` (`org_id`,`record_id`);--> statement-breakpoint
CREATE INDEX `audit_org_module_idx` ON `audit_logs` (`org_id`,`module`);--> statement-breakpoint
CREATE TABLE `backup_history` (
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
	`schema_version` integer DEFAULT 4 NOT NULL,
	`app_version` text DEFAULT '3.0.0' NOT NULL,
	`status` text DEFAULT 'completed' NOT NULL,
	`notes` text,
	`created_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `backup_org_created_idx` ON `backup_history` (`org_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `backup_org_backup_id_uq` ON `backup_history` (`org_id`,`backup_id`);--> statement-breakpoint
CREATE TABLE `documents` (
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
	`drive_file_id` text,
	`drive_folder_id` text,
	`drive_web_view_link` text,
	`uploaded_at` text,
	`revision` integer DEFAULT 1 NOT NULL,
	`deleted_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`created_by` text,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`tender_id`) REFERENCES `tenders`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `docs_org_doc_id_uq` ON `documents` (`org_id`,`document_id`);--> statement-breakpoint
CREATE INDEX `docs_org_tender_idx` ON `documents` (`org_id`,`tender_id`);--> statement-breakpoint
CREATE INDEX `docs_org_category_idx` ON `documents` (`org_id`,`category`);--> statement-breakpoint
CREATE INDEX `docs_org_sha256_idx` ON `documents` (`org_id`,`sha256`);--> statement-breakpoint
CREATE INDEX `docs_org_upload_status_idx` ON `documents` (`org_id`,`upload_status`);--> statement-breakpoint
CREATE INDEX `docs_org_created_idx` ON `documents` (`org_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `docs_object_key_idx` ON `documents` (`object_key`);--> statement-breakpoint
CREATE TABLE `migration_imports` (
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
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mig_org_entity_legacy_uq` ON `migration_imports` (`org_id`,`entity_type`,`legacy_id`);--> statement-breakpoint
CREATE INDEX `mig_org_batch_idx` ON `migration_imports` (`org_id`,`batch_id`);--> statement-breakpoint
CREATE TABLE `notifications` (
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
	FOREIGN KEY (`tender_id`) REFERENCES `tenders`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notif_org_notif_id_uq` ON `notifications` (`org_id`,`notification_id`);--> statement-breakpoint
CREATE INDEX `notif_org_read_idx` ON `notifications` (`org_id`,`read`);--> statement-breakpoint
CREATE INDEX `notif_org_kind_idx` ON `notifications` (`org_id`,`kind`);--> statement-breakpoint
CREATE INDEX `notif_org_due_idx` ON `notifications` (`org_id`,`due_date`);--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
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
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);--> statement-breakpoint
CREATE INDEX `push_org_user_idx` ON `push_subscriptions` (`org_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `settings` (
	`id` text PRIMARY KEY NOT NULL,
	`org_id` text NOT NULL,
	`key` text NOT NULL,
	`value_json` text NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text,
	FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `settings_org_key_uq` ON `settings` (`org_id`,`key`);