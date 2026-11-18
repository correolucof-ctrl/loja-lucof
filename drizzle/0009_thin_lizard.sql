CREATE TABLE `fulfillment` (
	`order_id` text PRIMARY KEY NOT NULL,
	`invoice_number` text,
	`invoice_key` text,
	`carrier` text,
	`tracking_number` text,
	`updated_by` integer,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
