CREATE TABLE `agent` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`plan` text NOT NULL,
	`account_ids` text,
	`schedule` text NOT NULL,
	`monthly_cap_usd` real DEFAULT 0 NOT NULL,
	`run_cap_usd` real,
	`enabled` integer DEFAULT false NOT NULL,
	`next_run_at` text,
	`last_run_at` text
);
--> statement-breakpoint
CREATE TABLE `agent_run` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`agent_id` text NOT NULL,
	`job_id` text,
	`due_at` text NOT NULL,
	`started_at` text,
	`finished_at` text,
	`state` text NOT NULL,
	`summary` text,
	`cost_usd` real DEFAULT 0 NOT NULL,
	FOREIGN KEY (`agent_id`) REFERENCES `agent`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`job_id`) REFERENCES `job`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_run_agent` ON `agent_run` (`agent_id`);--> statement-breakpoint
CREATE TABLE `edit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`label` text NOT NULL,
	`changes` text NOT NULL,
	`undone_at` text
);
--> statement-breakpoint
ALTER TABLE `job` ADD `agent_id` text;--> statement-breakpoint
ALTER TABLE `request_log` ADD `job_id` text;--> statement-breakpoint
ALTER TABLE `request_log` ADD `agent_id` text;