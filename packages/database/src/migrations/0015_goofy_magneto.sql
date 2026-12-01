ALTER TABLE "pm_mandates" ADD COLUMN "summary" varchar(1000) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pm_tasks" ADD COLUMN "summary" varchar(1000) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pm_tasks" ADD COLUMN "why" varchar(1000) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pm_tasks" ADD COLUMN "outcome" varchar(1000) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "pm_tasks" ADD COLUMN "owner_steps" jsonb DEFAULT '[]'::jsonb NOT NULL;