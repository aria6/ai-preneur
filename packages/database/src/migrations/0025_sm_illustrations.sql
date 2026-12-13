CREATE TABLE "pm_sm_illustrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(40) NOT NULL,
	"keywords" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"svg" text,
	"status" varchar(20) DEFAULT 'ready' NOT NULL,
	"note" varchar(500),
	"error_message" varchar(1000),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "pm_sm_illustrations_name_unique" ON "pm_sm_illustrations" USING btree ("name");