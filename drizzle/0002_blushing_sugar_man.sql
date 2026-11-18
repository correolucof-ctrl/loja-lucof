ALTER TABLE `users` ADD `requested_role` text;--> statement-breakpoint
ALTER TABLE `users` ADD `approval_status` text DEFAULT 'aprovado' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `reviewed_at` integer;--> statement-breakpoint
ALTER TABLE `users` ADD `reviewed_by` integer;