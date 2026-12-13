ALTER TABLE "pm_sm_campaigns" ADD COLUMN "video_theme_by_owner" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "pm_sm_campaigns" ADD COLUMN "video_theme_suggestion" varchar(60);--> statement-breakpoint
ALTER TABLE "pm_sm_campaigns" ADD COLUMN "video_theme_reason" varchar(300);