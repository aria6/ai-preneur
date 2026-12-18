ALTER TABLE "sm_admin_items" ADD COLUMN "confidence" varchar(10);--> statement-breakpoint
ALTER TABLE "sm_admin_items" ADD COLUMN "auto_approved" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sm_admin_profiles" ADD COLUMN "auto_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sm_admin_profiles" ADD COLUMN "auto_comment_labels" text[] DEFAULT '{praise}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "sm_admin_profiles" ADD COLUMN "auto_dm_labels" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "sm_admin_profiles" ADD COLUMN "auto_daily_limit" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "sm_admin_profiles" ADD COLUMN "active_start_hour" integer DEFAULT 7 NOT NULL;--> statement-breakpoint
ALTER TABLE "sm_admin_profiles" ADD COLUMN "active_end_hour" integer DEFAULT 22 NOT NULL;