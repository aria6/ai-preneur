ALTER TYPE "public"."pm_decision_kind" ADD VALUE 'sm_content_review';--> statement-breakpoint
ALTER TYPE "public"."pm_decision_kind" ADD VALUE 'sm_content_issue';--> statement-breakpoint
ALTER TYPE "public"."pm_document_kind" ADD VALUE 'sm_evaluation';--> statement-breakpoint
ALTER TYPE "public"."pm_job_kind" ADD VALUE 'sm_produce';--> statement-breakpoint
ALTER TYPE "public"."pm_job_kind" ADD VALUE 'sm_evaluation';--> statement-breakpoint
ALTER TYPE "public"."pm_sm_content_status" ADD VALUE 'scripting' BEFORE 'cancelled';--> statement-breakpoint
ALTER TYPE "public"."pm_sm_content_status" ADD VALUE 'rendering' BEFORE 'cancelled';--> statement-breakpoint
ALTER TYPE "public"."pm_sm_content_status" ADD VALUE 'review' BEFORE 'cancelled';--> statement-breakpoint
ALTER TYPE "public"."pm_sm_content_status" ADD VALUE 'approved' BEFORE 'cancelled';--> statement-breakpoint
ALTER TYPE "public"."pm_sm_content_status" ADD VALUE 'publishing' BEFORE 'cancelled';--> statement-breakpoint
ALTER TYPE "public"."pm_sm_content_status" ADD VALUE 'published' BEFORE 'cancelled';--> statement-breakpoint
ALTER TYPE "public"."pm_sm_content_status" ADD VALUE 'postponed' BEFORE 'cancelled';--> statement-breakpoint
ALTER TYPE "public"."pm_sm_content_status" ADD VALUE 'failed' BEFORE 'cancelled';--> statement-breakpoint
ALTER TABLE "pm_sm_campaigns" ADD COLUMN "evaluated_week" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "recipe" jsonb;--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "revision_note" varchar(2000);--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "render_id" uuid;--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "review_opened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "reminded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "approved_by_id" uuid;--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "error_message" varchar(1000);--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "publish_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "next_attempt_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "container_id" varchar(128);--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "publish_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "publish_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "external_media_id" varchar(128);--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "external_url" varchar(500);--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD COLUMN "media_deleted_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "pm_sm_contents_status_scheduled_idx" ON "pm_sm_contents" USING btree ("status","scheduled_at");