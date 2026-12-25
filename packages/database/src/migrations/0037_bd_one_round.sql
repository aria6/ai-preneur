ALTER TABLE "bd_cases" ADD COLUMN "owner_way" varchar(2000) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "bd_cases" ADD COLUMN "plan" jsonb;--> statement-breakpoint
ALTER TABLE "bd_cases" ADD COLUMN "market" jsonb;--> statement-breakpoint
ALTER TABLE "bd_settings" ADD COLUMN "max_break_even_pct" integer DEFAULT 70 NOT NULL;--> statement-breakpoint
ALTER TABLE "bd_settings" ADD COLUMN "max_recover_months" integer DEFAULT 12 NOT NULL;