CREATE TYPE "public"."pm_sm_campaign_status" AS ENUM('strategy_drafting', 'strategy_review', 'running', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."pm_sm_content_status" AS ENUM('planned', 'cancelled');--> statement-breakpoint
ALTER TYPE "public"."pm_decision_kind" ADD VALUE 'sm_strategy_review';--> statement-breakpoint
ALTER TYPE "public"."pm_document_kind" ADD VALUE 'sm_strategy';--> statement-breakpoint
ALTER TYPE "public"."pm_job_kind" ADD VALUE 'sm_strategy';--> statement-breakpoint
ALTER TYPE "public"."pm_mandate_status" ADD VALUE 'in_progress';--> statement-breakpoint
ALTER TYPE "public"."pm_mandate_status" ADD VALUE 'completed';--> statement-breakpoint
CREATE TABLE "pm_sm_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"mandate_id" uuid NOT NULL,
	"status" "pm_sm_campaign_status" DEFAULT 'strategy_drafting' NOT NULL,
	"publisher_batch_id" uuid NOT NULL,
	"account_username" varchar(150),
	"language" varchar(10) DEFAULT 'id' NOT NULL,
	"start_date" date NOT NULL,
	"created_by_id" uuid,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pm_sm_contents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"ref" varchar(10) NOT NULL,
	"sort_order" integer NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"pillar" varchar(100) NOT NULL,
	"title" varchar(200) NOT NULL,
	"summary" varchar(1000) NOT NULL,
	"brief" varchar(2000) DEFAULT '' NOT NULL,
	"template" varchar(30) NOT NULL,
	"owner_edited" boolean DEFAULT false NOT NULL,
	"status" "pm_sm_content_status" DEFAULT 'planned' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pm_sm_campaigns" ADD CONSTRAINT "pm_sm_campaigns_project_id_pm_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."pm_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pm_sm_campaigns" ADD CONSTRAINT "pm_sm_campaigns_mandate_id_pm_mandates_id_fk" FOREIGN KEY ("mandate_id") REFERENCES "public"."pm_mandates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pm_sm_contents" ADD CONSTRAINT "pm_sm_contents_campaign_id_pm_sm_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."pm_sm_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pm_sm_campaigns_project_idx" ON "pm_sm_campaigns" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pm_sm_campaigns_one_open_per_mandate" ON "pm_sm_campaigns" USING btree ("mandate_id") WHERE "pm_sm_campaigns"."status" <> 'cancelled';--> statement-breakpoint
CREATE UNIQUE INDEX "pm_sm_campaigns_one_active_per_account" ON "pm_sm_campaigns" USING btree ("publisher_batch_id") WHERE "pm_sm_campaigns"."status" in ('strategy_drafting', 'strategy_review', 'running');--> statement-breakpoint
CREATE UNIQUE INDEX "pm_sm_contents_campaign_ref" ON "pm_sm_contents" USING btree ("campaign_id","ref");--> statement-breakpoint
CREATE INDEX "pm_sm_contents_scheduled_idx" ON "pm_sm_contents" USING btree ("scheduled_at");