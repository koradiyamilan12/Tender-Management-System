-- Additive performance indexes for soft-delete-filtered sorting, deadlines, and dashboard aggregates.
CREATE INDEX IF NOT EXISTS `tenders_org_del_updated_idx` ON `tenders` (`org_id`, `deleted_at`, `updated_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `tenders_org_del_deadline_idx` ON `tenders` (`org_id`, `deleted_at`, `submission_deadline`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `docs_org_del_created_idx` ON `documents` (`org_id`, `deleted_at`, `created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `payments_org_del_status_idx` ON `payments` (`org_id`, `deleted_at`, `payment_status`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `wo_org_del_status_idx` ON `work_orders` (`org_id`, `deleted_at`, `status`);
