CREATE TABLE `telegram_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`bot_username` text NOT NULL,
	`token_ciphertext` text NOT NULL,
	`token_iv` text NOT NULL,
	`chat_id` text,
	`pairing_hash` text,
	`pairing_expires_at` integer
);
