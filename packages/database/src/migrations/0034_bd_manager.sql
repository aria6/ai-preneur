CREATE TYPE "public"."pm_bd_capital_version" AS ENUM('minimal', 'ideal');--> statement-breakpoint
CREATE TYPE "public"."pm_bd_case_status" AS ENUM('drafting', 'review', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."pm_bd_stage" AS ENUM('model', 'capital', 'pricing', 'projection', 'conclusion');--> statement-breakpoint
ALTER TYPE "public"."pm_decision_kind" ADD VALUE 'bd_stage_review';--> statement-breakpoint
ALTER TYPE "public"."pm_job_kind" ADD VALUE 'bd_stage';--> statement-breakpoint
CREATE TABLE "pm_bd_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"mandate_id" uuid NOT NULL,
	"status" "pm_bd_case_status" DEFAULT 'drafting' NOT NULL,
	"stage" "pm_bd_stage" DEFAULT 'model' NOT NULL,
	"capital_version" "pm_bd_capital_version" DEFAULT 'minimal' NOT NULL,
	"model" jsonb,
	"capital" jsonb,
	"pricing" jsonb,
	"projection" jsonb,
	"conclusion" jsonb,
	"conclusion_stale" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "pm_bd_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"payback_normal_max_months" integer DEFAULT 12 NOT NULL,
	"payback_pessimistic_max_months" integer DEFAULT 24 NOT NULL,
	"max_capital" bigint,
	"target_monthly_profit" bigint,
	"updated_by_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pm_bd_cases" ADD CONSTRAINT "pm_bd_cases_project_id_pm_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."pm_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pm_bd_cases" ADD CONSTRAINT "pm_bd_cases_mandate_id_pm_mandates_id_fk" FOREIGN KEY ("mandate_id") REFERENCES "public"."pm_mandates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pm_bd_cases_project_idx" ON "pm_bd_cases" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pm_bd_cases_one_open_per_mandate" ON "pm_bd_cases" USING btree ("mandate_id") WHERE "pm_bd_cases"."status" <> 'cancelled';--> statement-breakpoint
-- BD Manager AIgent permissions. Inserted here so deploys that only run migrations have
-- them (`pnpm db:seed` keeps category/description in sync). Roles that manage PM HQ get
-- them too, since business development mandates come from PM HQ.
INSERT INTO "permissions" ("key", "category", "description") VALUES
  ('bd.manager.view', 'Business Development AIgency', 'Melihat business case: model bisnis, kebutuhan modal, harga, proyeksi, dan kesimpulan.'),
  ('bd.manager.manage', 'Business Development AIgency', 'Menyetujui/merevisi tiap tahap business case, mengubah asumsi angka, dan mengatur Kriteria Proyeksi.')
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT "role_id", 'bd.manager.view' FROM "role_permissions" WHERE "permission_key" = 'pm_hq.view'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT "role_id", 'bd.manager.manage' FROM "role_permissions" WHERE "permission_key" = 'pm_hq.manage'
ON CONFLICT DO NOTHING;
