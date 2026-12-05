CREATE TYPE "public"."pm_sm_render_kind" AS ENUM('sample', 'content');--> statement-breakpoint
CREATE TYPE "public"."pm_sm_render_status" AS ENUM('queued', 'running', 'succeeded', 'failed', 'cancelled');--> statement-breakpoint
CREATE TABLE "pm_sm_renders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"content_id" uuid,
	"kind" "pm_sm_render_kind" NOT NULL,
	"template" varchar(30) NOT NULL,
	"status" "pm_sm_render_status" DEFAULT 'queued' NOT NULL,
	"recipe" jsonb NOT NULL,
	"voice" jsonb NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"video_key" varchar(300),
	"thumbnail_key" varchar(300),
	"duration_sec" integer,
	"size_bytes" integer,
	"error_message" text,
	"requested_by_id" uuid,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pm_sm_campaigns" ADD COLUMN "voice" varchar(100);--> statement-breakpoint
ALTER TABLE "pm_sm_campaigns" ADD COLUMN "voice_rate" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "pm_sm_campaigns" ADD COLUMN "voice_pitch" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "pm_sm_renders" ADD CONSTRAINT "pm_sm_renders_campaign_id_pm_sm_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."pm_sm_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pm_sm_renders" ADD CONSTRAINT "pm_sm_renders_content_id_pm_sm_contents_id_fk" FOREIGN KEY ("content_id") REFERENCES "public"."pm_sm_contents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pm_sm_renders_campaign_idx" ON "pm_sm_renders" USING btree ("campaign_id");--> statement-breakpoint
CREATE INDEX "pm_sm_renders_status_idx" ON "pm_sm_renders" USING btree ("status","created_at");