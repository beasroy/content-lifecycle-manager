CREATE TABLE `agencies` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(120) NOT NULL,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `agencies_id` PRIMARY KEY(`id`),
	CONSTRAINT `agencies_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
ALTER TABLE `content` ADD `agency_id` int NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `agency_id` int;--> statement-breakpoint
ALTER TABLE `content` ADD CONSTRAINT `content_agency_id_agencies_id_fk` FOREIGN KEY (`agency_id`) REFERENCES `agencies`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `users` ADD CONSTRAINT `users_agency_id_agencies_id_fk` FOREIGN KEY (`agency_id`) REFERENCES `agencies`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_content_agency` ON `content` (`agency_id`);