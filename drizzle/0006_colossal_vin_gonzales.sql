CREATE TABLE `checkout_alerts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`order_id` text,
	`reason` text NOT NULL,
	`details_json` text NOT NULL,
	`delivery_status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	`sent_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `checkout_alerts_created` ON `checkout_alerts` (`created_at`);--> statement-breakpoint
CREATE INDEX `checkout_alerts_order` ON `checkout_alerts` (`order_id`);--> statement-breakpoint
ALTER TABLE `users` ADD `whatsapp` text;