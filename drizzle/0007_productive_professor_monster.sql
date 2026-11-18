CREATE TABLE `telegram_notifications` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_id` text NOT NULL,
	`event` text NOT NULL,
	`details_json` text NOT NULL,
	`delivery_status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	`sent_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `telegram_notifications_order_event` ON `telegram_notifications` (`order_id`,`event`);--> statement-breakpoint
CREATE INDEX `telegram_notifications_created` ON `telegram_notifications` (`created_at`);