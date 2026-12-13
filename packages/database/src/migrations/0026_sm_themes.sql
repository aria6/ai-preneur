ALTER TYPE "public"."pm_job_kind" ADD VALUE 'sm_theme';--> statement-breakpoint
CREATE TABLE "pm_sm_themes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid,
	"name" varchar(60) NOT NULL,
	"description" varchar(300) DEFAULT '' NOT NULL,
	"colors" jsonb NOT NULL,
	"motif" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pm_sm_campaigns" ALTER COLUMN "video_palette" SET DATA TYPE varchar(60);--> statement-breakpoint
ALTER TABLE "pm_sm_campaigns" ALTER COLUMN "video_palette" SET DEFAULT 'ungu';--> statement-breakpoint
ALTER TABLE "pm_sm_themes" ADD CONSTRAINT "pm_sm_themes_campaign_id_pm_sm_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."pm_sm_campaigns"("id") ON DELETE set null ON UPDATE no action;