CREATE TYPE "public"."pm_assignee" AS ENUM('hq', 'owner', 'department');--> statement-breakpoint
CREATE TYPE "public"."pm_decision_kind" AS ENUM('charter_review', 'delegation_review', 'task_review', 'report_review');--> statement-breakpoint
CREATE TYPE "public"."pm_decision_resolution" AS ENUM('approved', 'revised', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."pm_decision_status" AS ENUM('open', 'resolved');--> statement-breakpoint
CREATE TYPE "public"."pm_department" AS ENUM('social_media', 'business_development', 'software_house', 'digital_marketing', 'digital_content', 'education', 'iot', 'food_estate');--> statement-breakpoint
CREATE TYPE "public"."pm_document_kind" AS ENUM('charter', 'delegation', 'report');--> statement-breakpoint
CREATE TYPE "public"."pm_document_source" AS ENUM('ai', 'edited');--> statement-breakpoint
CREATE TYPE "public"."pm_document_status" AS ENUM('pending', 'approved', 'superseded');--> statement-breakpoint
CREATE TYPE "public"."pm_job_kind" AS ENUM('charter', 'delegation', 'task', 'report');--> statement-breakpoint
CREATE TYPE "public"."pm_job_status" AS ENUM('queued', 'running', 'succeeded', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."pm_mandate_status" AS ENUM('awaiting_department');--> statement-breakpoint
CREATE TYPE "public"."pm_project_status" AS ENUM('charter_drafting', 'charter_review', 'delegation_drafting', 'delegation_review', 'running', 'report_drafting', 'report_review', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."pm_task_status" AS ENUM('todo', 'queued', 'running', 'review', 'failed', 'waiting_department', 'done', 'cancelled');--> statement-breakpoint
CREATE TABLE "pm_ai_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" "pm_job_kind" NOT NULL,
	"task_id" uuid,
	"revision_note" varchar(2000),
	"status" "pm_job_status" DEFAULT 'queued' NOT NULL,
	"error_message" varchar(1000),
	"attempts" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer,
	"meta" jsonb,
	"requested_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"heartbeat_at" timestamp with time zone,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "pm_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" "pm_decision_kind" NOT NULL,
	"ref_id" uuid NOT NULL,
	"title" varchar(300) NOT NULL,
	"status" "pm_decision_status" DEFAULT 'open' NOT NULL,
	"resolution" "pm_decision_resolution",
	"resolved_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "pm_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" "pm_document_kind" NOT NULL,
	"version" integer NOT NULL,
	"status" "pm_document_status" DEFAULT 'pending' NOT NULL,
	"source" "pm_document_source" DEFAULT 'ai' NOT NULL,
	"content" jsonb NOT NULL,
	"revision_note" varchar(2000),
	"meta" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "pm_mandates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"department" "pm_department" NOT NULL,
	"scope" varchar(2000) NOT NULL,
	"deliverables" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"success_criteria" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"deadline_day" integer,
	"status" "pm_mandate_status" DEFAULT 'awaiting_department' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pm_projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(200) NOT NULL,
	"goal" varchar(2000) NOT NULL,
	"objective" varchar(2000) DEFAULT '' NOT NULL,
	"duration_days" integer,
	"status" "pm_project_status" DEFAULT 'charter_drafting' NOT NULL,
	"bank_idea_id" uuid,
	"idea_snapshot" jsonb,
	"started_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pm_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"mandate_id" uuid,
	"ref" varchar(10) NOT NULL,
	"sort_order" integer NOT NULL,
	"title" varchar(200) NOT NULL,
	"description" varchar(2000) DEFAULT '' NOT NULL,
	"assignee" "pm_assignee" NOT NULL,
	"department" "pm_department",
	"depends_on" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"due_day" integer,
	"status" "pm_task_status" DEFAULT 'todo' NOT NULL,
	"results" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" varchar(2000) DEFAULT '' NOT NULL,
	"error_message" varchar(1000),
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pm_ai_jobs" ADD CONSTRAINT "pm_ai_jobs_project_id_pm_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."pm_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pm_ai_jobs" ADD CONSTRAINT "pm_ai_jobs_task_id_pm_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."pm_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pm_decisions" ADD CONSTRAINT "pm_decisions_project_id_pm_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."pm_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pm_documents" ADD CONSTRAINT "pm_documents_project_id_pm_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."pm_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pm_mandates" ADD CONSTRAINT "pm_mandates_project_id_pm_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."pm_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pm_tasks" ADD CONSTRAINT "pm_tasks_project_id_pm_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."pm_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pm_tasks" ADD CONSTRAINT "pm_tasks_mandate_id_pm_mandates_id_fk" FOREIGN KEY ("mandate_id") REFERENCES "public"."pm_mandates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pm_ai_jobs_status_created_idx" ON "pm_ai_jobs" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "pm_ai_jobs_project_created_idx" ON "pm_ai_jobs" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "pm_ai_jobs_one_active_per_task" ON "pm_ai_jobs" USING btree ("task_id") WHERE "pm_ai_jobs"."status" in ('queued', 'running') and "pm_ai_jobs"."task_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "pm_ai_jobs_one_active_per_project_kind" ON "pm_ai_jobs" USING btree ("project_id","kind") WHERE "pm_ai_jobs"."status" in ('queued', 'running') and "pm_ai_jobs"."kind" <> 'task';--> statement-breakpoint
CREATE UNIQUE INDEX "pm_ai_jobs_one_running" ON "pm_ai_jobs" USING btree ("status") WHERE "pm_ai_jobs"."status" = 'running';--> statement-breakpoint
CREATE INDEX "pm_decisions_status_created_idx" ON "pm_decisions" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "pm_decisions_project_idx" ON "pm_decisions" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pm_decisions_one_open_per_ref" ON "pm_decisions" USING btree ("ref_id") WHERE "pm_decisions"."status" = 'open';--> statement-breakpoint
CREATE UNIQUE INDEX "pm_documents_project_kind_version" ON "pm_documents" USING btree ("project_id","kind","version");--> statement-breakpoint
CREATE UNIQUE INDEX "pm_mandates_project_department" ON "pm_mandates" USING btree ("project_id","department");--> statement-breakpoint
CREATE INDEX "pm_projects_archived_created_idx" ON "pm_projects" USING btree ("archived_at","created_at");--> statement-breakpoint
CREATE INDEX "pm_projects_bank_idea_idx" ON "pm_projects" USING btree ("bank_idea_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pm_tasks_project_ref" ON "pm_tasks" USING btree ("project_id","ref");--> statement-breakpoint
CREATE INDEX "pm_tasks_project_order_idx" ON "pm_tasks" USING btree ("project_id","sort_order");