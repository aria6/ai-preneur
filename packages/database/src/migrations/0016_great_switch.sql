ALTER TYPE "public"."pm_job_kind" ADD VALUE 'sync';--> statement-breakpoint
ALTER TABLE "pm_mandates" ADD COLUMN "instruction_stale" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "pm_tasks" ADD COLUMN "instruction_stale" boolean DEFAULT false NOT NULL;