CREATE TABLE "database_backups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"status" varchar(20) NOT NULL,
	"file_name" varchar(200) NOT NULL,
	"size_bytes" bigint,
	"error" text,
	"created_by_id" uuid,
	"created_by_name" varchar(200) NOT NULL,
	"created_by_email" varchar(320) NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "database_backups_started_at_idx" ON "database_backups" USING btree ("started_at");