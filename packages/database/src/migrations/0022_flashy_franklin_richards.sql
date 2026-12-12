ALTER TABLE "pm_sm_contents" ADD COLUMN "rush_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pm_sm_renders" ADD COLUMN "urgent" boolean DEFAULT false NOT NULL;