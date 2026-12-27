-- Per-user notification read state.
-- notifications.read remains as the legacy org-wide flag; notification_user_state
-- overrides it per (org, notification, user) so one user marking a broadcast
-- notification read no longer marks it read for everyone.
CREATE UNIQUE INDEX IF NOT EXISTS `notif_org_id_uq` ON `notifications` (`org_id`, `id`);--> statement-breakpoint

CREATE TABLE IF NOT EXISTS `notification_user_state` (
	`org_id` text NOT NULL,
	`notification_id` text NOT NULL,
	`user_id` text NOT NULL,
	`read` integer DEFAULT 0 NOT NULL,
	`read_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`org_id`, `notification_id`, `user_id`),
	FOREIGN KEY (`org_id`,`notification_id`) REFERENCES `notifications`(`org_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`org_id`,`user_id`) REFERENCES `users`(`org_id`,`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "notif_state_read_chk" CHECK("notification_user_state"."read" in (0, 1))
);
