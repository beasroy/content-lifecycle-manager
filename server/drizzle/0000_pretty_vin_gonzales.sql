CREATE TABLE `approval_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`content_id` int NOT NULL,
	`actor_id` int NOT NULL,
	`action` enum('submit','approve','reject') NOT NULL,
	`from_state` varchar(40) NOT NULL,
	`to_state` varchar(40) NOT NULL,
	`stage` varchar(40),
	`comment` text,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `approval_history_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `content` (
	`id` int AUTO_INCREMENT NOT NULL,
	`type` enum('campaign','ad') NOT NULL,
	`parent_id` int,
	`title` varchar(200) NOT NULL,
	`body` text,
	`status` enum('DRAFT','PENDING_BRAND_REVIEW','PENDING_COMPLIANCE_REVIEW','APPROVED') NOT NULL DEFAULT 'DRAFT',
	`current_version` int NOT NULL DEFAULT 1,
	`created_by` int NOT NULL,
	`created_at` timestamp DEFAULT (now()),
	`updated_at` timestamp DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `content_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `content_version_media` (
	`id` int AUTO_INCREMENT NOT NULL,
	`version_id` int NOT NULL,
	`media_type` enum('image','video') NOT NULL,
	`url` varchar(500) NOT NULL,
	`storage_key` varchar(500),
	`position` int NOT NULL DEFAULT 0,
	CONSTRAINT `content_version_media_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `content_versions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`content_id` int NOT NULL,
	`version_no` int NOT NULL,
	`title` varchar(200) NOT NULL,
	`body` text,
	`payload_hash` char(64) NOT NULL,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `content_versions_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_content_version` UNIQUE(`content_id`,`version_no`)
);
--> statement-breakpoint
CREATE TABLE `media` (
	`id` int AUTO_INCREMENT NOT NULL,
	`content_id` int NOT NULL,
	`media_type` enum('image','video') NOT NULL,
	`url` varchar(500) NOT NULL,
	`storage_key` varchar(500),
	`status` enum('ready','pending_upload') NOT NULL DEFAULT 'ready',
	`position` int NOT NULL DEFAULT 0,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `media_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(120) NOT NULL,
	`email` varchar(190) NOT NULL,
	`password_hash` varchar(255) NOT NULL,
	`role` enum('admin','creator','brand_reviewer','compliance_reviewer') NOT NULL,
	`created_at` timestamp DEFAULT (now()),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
ALTER TABLE `approval_history` ADD CONSTRAINT `approval_history_content_id_content_id_fk` FOREIGN KEY (`content_id`) REFERENCES `content`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `approval_history` ADD CONSTRAINT `approval_history_actor_id_users_id_fk` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `content` ADD CONSTRAINT `content_parent_id_content_id_fk` FOREIGN KEY (`parent_id`) REFERENCES `content`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `content` ADD CONSTRAINT `content_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `content_version_media` ADD CONSTRAINT `content_version_media_version_id_content_versions_id_fk` FOREIGN KEY (`version_id`) REFERENCES `content_versions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `content_versions` ADD CONSTRAINT `content_versions_content_id_content_id_fk` FOREIGN KEY (`content_id`) REFERENCES `content`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `media` ADD CONSTRAINT `media_content_id_content_id_fk` FOREIGN KEY (`content_id`) REFERENCES `content`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_hist_content` ON `approval_history` (`content_id`);--> statement-breakpoint
CREATE INDEX `idx_content_parent` ON `content` (`parent_id`);--> statement-breakpoint
CREATE INDEX `idx_content_status` ON `content` (`status`);--> statement-breakpoint
CREATE INDEX `idx_vermedia_version` ON `content_version_media` (`version_id`);--> statement-breakpoint
CREATE INDEX `idx_ver_content` ON `content_versions` (`content_id`);--> statement-breakpoint
CREATE INDEX `idx_media_content` ON `media` (`content_id`);