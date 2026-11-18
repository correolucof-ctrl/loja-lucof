CREATE TABLE `login_attempts` (
	`email_hash` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL,
	`reset_at` integer NOT NULL
);
