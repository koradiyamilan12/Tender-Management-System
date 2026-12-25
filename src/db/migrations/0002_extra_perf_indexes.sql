-- Additive non-destructive performance indexes for supervisor-scoped tender queries and notification listing.
CREATE INDEX IF NOT EXISTS `tenders_org_del_sup_idx` ON `tenders` (`org_id`, `deleted_at`, `supervisor_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `notif_org_created_idx` ON `notifications` (`org_id`, `created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `sites_org_del_updated_idx` ON `sites` (`org_id`, `deleted_at`, `updated_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `supervisors_org_del_updated_idx` ON `supervisors` (`org_id`, `deleted_at`, `updated_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `bg_org_del_updated_idx` ON `bank_guarantees` (`org_id`, `deleted_at`, `updated_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `daily_org_del_date_idx` ON `daily_updates` (`org_id`, `deleted_at`, `report_date`);
