ALTER TABLE "bd_settings" ADD COLUMN "paused" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bd_settings" ADD COLUMN "draft_timeout_minutes" integer DEFAULT 15 NOT NULL;