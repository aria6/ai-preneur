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
	"model" jsonb,
	"capital" jsonb,
	"pricing" jsonb,
	"projection" jsonb,
	"conclusion" jsonb,
	"conclusion_stale" boolean DEFAULT false NOT NULL,
	"criteria" jsonb,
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
	"paused" boolean DEFAULT false NOT NULL,
	"draft_timeout_minutes" integer DEFAULT 15 NOT NULL,
	"updated_by_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "bd_cases_created_idx" ON "bd_cases" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "bd_cases_status_queued_idx" ON "bd_cases" USING btree ("status","queued_at");--> statement-breakpoint
CREATE INDEX "bd_cases_bank_idea_idx" ON "bd_cases" USING btree ("bank_idea_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bd_cases_one_running" ON "bd_cases" USING btree ("status") WHERE "bd_cases"."status" = 'running';--> statement-breakpoint
-- BD Manager AIgent (Cek Proyeksi) permissions. Inserted here so deploys that only run
-- migrations have them (`pnpm db:seed` keeps category/description in sync). Roles that can
-- see or manage PM HQ get the matching BD permission.
INSERT INTO "permissions" ("key", "category", "description") VALUES
  ('bd.manager.view', 'Business Development AIgency', 'Melihat Cek Proyeksi: model bisnis, kebutuhan modal, harga, proyeksi, dan kesimpulan.'),
  ('bd.manager.manage', 'Business Development AIgency', 'Membuat Cek Proyeksi (dari Bank Idea atau manual), mengubah asumsi angka, menyetujui hasil, dan mengatur Kriteria Proyeksi.')
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT "role_id", 'bd.manager.view' FROM "role_permissions" WHERE "permission_key" = 'pm_hq.view'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT "role_id", 'bd.manager.manage' FROM "role_permissions" WHERE "permission_key" = 'pm_hq.manage'
ON CONFLICT DO NOTHING;
