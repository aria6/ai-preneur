-- BD Manager AIgent becomes standalone "Cek Proyeksi" (no longer a PM HQ department):
-- PM HQ business-development jobs/decisions and the per-mandate cases are removed;
-- Kriteria Proyeksi are kept.
DELETE FROM "pm_ai_jobs" WHERE "kind"::text = 'bd_stage';--> statement-breakpoint
DELETE FROM "pm_decisions" WHERE "kind"::text = 'bd_stage_review';--> statement-breakpoint
CREATE TYPE "public"."bd_capital_version" AS ENUM('minimal', 'ideal');--> statement-breakpoint
CREATE TYPE "public"."bd_case_status" AS ENUM('queued', 'running', 'review', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."bd_phase" AS ENUM('draft', 'conclusion');--> statement-breakpoint
CREATE TYPE "public"."bd_source" AS ENUM('bank_idea', 'manual');--> statement-breakpoint
CREATE TABLE "bd_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(200) NOT NULL,
	"source" "bd_source" NOT NULL,
	"bank_idea_id" uuid,
	"description" text DEFAULT '' NOT NULL,
	"notes" varchar(2000) DEFAULT '' NOT NULL,
	"status" "bd_case_status" DEFAULT 'queued' NOT NULL,
	"phase" "bd_phase" DEFAULT 'draft' NOT NULL,
	"capital_version" "bd_capital_version" DEFAULT 'minimal' NOT NULL,
	"model" jsonb,
	"capital" jsonb,
	"pricing" jsonb,
	"projection" jsonb,
	"conclusion" jsonb,
	"conclusion_stale" boolean DEFAULT false NOT NULL,
	"revision_note" varchar(2000),
	"error_message" varchar(1000),
	"attempts" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer,
	"meta" jsonb,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"queued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"heartbeat_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"approved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "bd_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"payback_normal_max_months" integer DEFAULT 12 NOT NULL,
	"payback_pessimistic_max_months" integer DEFAULT 24 NOT NULL,
	"max_capital" bigint,
	"target_monthly_profit" bigint,
	"updated_by_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
INSERT INTO "bd_settings" ("id", "payback_normal_max_months", "payback_pessimistic_max_months", "max_capital", "target_monthly_profit", "updated_by_id")
SELECT "id", "payback_normal_max_months", "payback_pessimistic_max_months", "max_capital", "target_monthly_profit", "updated_by_id" FROM "pm_bd_settings";--> statement-breakpoint
DROP TABLE "pm_bd_cases" CASCADE;--> statement-breakpoint
DROP TABLE "pm_bd_settings" CASCADE;--> statement-breakpoint
ALTER TABLE "pm_decisions" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."pm_decision_kind";--> statement-breakpoint
CREATE TYPE "public"."pm_decision_kind" AS ENUM('charter_review', 'delegation_review', 'task_review', 'report_review', 'sm_strategy_review', 'sm_content_review', 'sm_content_issue');--> statement-breakpoint
ALTER TABLE "pm_decisions" ALTER COLUMN "kind" SET DATA TYPE "public"."pm_decision_kind" USING "kind"::"public"."pm_decision_kind";--> statement-breakpoint
-- The partial index compares "kind" with the enum: drop it while the type is rebuilt.
DROP INDEX "pm_ai_jobs_one_active_per_project_kind";--> statement-breakpoint
ALTER TABLE "pm_ai_jobs" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."pm_job_kind";--> statement-breakpoint
CREATE TYPE "public"."pm_job_kind" AS ENUM('charter', 'delegation', 'task', 'report', 'sync', 'sm_strategy', 'sm_produce', 'sm_evaluation', 'sm_theme');--> statement-breakpoint
ALTER TABLE "pm_ai_jobs" ALTER COLUMN "kind" SET DATA TYPE "public"."pm_job_kind" USING "kind"::"public"."pm_job_kind";--> statement-breakpoint
CREATE UNIQUE INDEX "pm_ai_jobs_one_active_per_project_kind" ON "pm_ai_jobs" USING btree ("project_id","kind") WHERE "pm_ai_jobs"."status" in ('queued', 'running') and "pm_ai_jobs"."kind" <> 'task';--> statement-breakpoint
CREATE INDEX "bd_cases_created_idx" ON "bd_cases" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "bd_cases_status_queued_idx" ON "bd_cases" USING btree ("status","queued_at");--> statement-breakpoint
CREATE INDEX "bd_cases_bank_idea_idx" ON "bd_cases" USING btree ("bank_idea_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bd_cases_one_running" ON "bd_cases" USING btree ("status") WHERE "bd_cases"."status" = 'running';--> statement-breakpoint
DROP TYPE "public"."pm_bd_capital_version";--> statement-breakpoint
DROP TYPE "public"."pm_bd_case_status";--> statement-breakpoint
DROP TYPE "public"."pm_bd_stage";--> statement-breakpoint
UPDATE "permissions" SET "description" = 'Melihat Cek Proyeksi: model bisnis, kebutuhan modal, harga, proyeksi, dan kesimpulan.' WHERE "key" = 'bd.manager.view';--> statement-breakpoint
UPDATE "permissions" SET "description" = 'Membuat Cek Proyeksi (dari Bank Idea atau manual), mengubah asumsi angka, menyetujui hasil, dan mengatur Kriteria Proyeksi.' WHERE "key" = 'bd.manager.manage';
