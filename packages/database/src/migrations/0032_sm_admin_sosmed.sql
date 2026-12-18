CREATE TYPE "public"."sm_admin_item_kind" AS ENUM('comment', 'dm');--> statement-breakpoint
CREATE TYPE "public"."sm_admin_item_status" AS ENUM('pending', 'drafting', 'review', 'needs_owner', 'not_needed', 'approved', 'sending', 'sent', 'skipped', 'failed', 'expired');--> statement-breakpoint
CREATE TYPE "public"."sm_admin_notes_status" AS ENUM('idle', 'queued', 'running', 'failed');--> statement-breakpoint
CREATE TABLE "sm_admin_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"source_id" uuid NOT NULL,
	"kind" "sm_admin_item_kind" NOT NULL,
	"comment_id" uuid,
	"conversation_id" uuid,
	"trigger_message_id" uuid,
	"incoming_at" timestamp with time zone NOT NULL,
	"status" "sm_admin_item_status" DEFAULT 'pending' NOT NULL,
	"label" varchar(20),
	"priority" integer DEFAULT 0 NOT NULL,
	"ai_note" varchar(1000),
	"draft" text,
	"redraft_note" varchar(1000),
	"final_text" text,
	"send_after" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"external_reply_id" varchar(300),
	"error_message" varchar(1000),
	"drafted_at" timestamp with time zone,
	"decided_by_id" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sm_admin_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"enabled_at" timestamp with time zone,
	"notes" text DEFAULT '' NOT NULL,
	"notes_source" varchar(10) DEFAULT 'owner' NOT NULL,
	"notes_status" "sm_admin_notes_status" DEFAULT 'idle' NOT NULL,
	"notes_error" varchar(1000),
	"notes_updated_at" timestamp with time zone,
	"last_pull_at" timestamp with time zone,
	"last_pull_error" varchar(1000),
	"inbox_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sm_admin_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"pull_minutes" integer DEFAULT 15 NOT NULL,
	"send_gap_min_minutes" integer DEFAULT 2 NOT NULL,
	"send_gap_max_minutes" integer DEFAULT 8 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sm_admin_settings_singleton" CHECK ("sm_admin_settings"."id" = 1),
	CONSTRAINT "sm_admin_settings_gap_order" CHECK ("sm_admin_settings"."send_gap_max_minutes" >= "sm_admin_settings"."send_gap_min_minutes")
);
--> statement-breakpoint
ALTER TABLE "sm_admin_items" ADD CONSTRAINT "sm_admin_items_account_id_sm_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."sm_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sm_admin_items" ADD CONSTRAINT "sm_admin_items_source_id_sm_collection_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sm_collection_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sm_admin_items" ADD CONSTRAINT "sm_admin_items_comment_id_sm_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."sm_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sm_admin_items" ADD CONSTRAINT "sm_admin_items_conversation_id_sm_dm_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."sm_dm_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sm_admin_items" ADD CONSTRAINT "sm_admin_items_trigger_message_id_sm_dm_messages_id_fk" FOREIGN KEY ("trigger_message_id") REFERENCES "public"."sm_dm_messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sm_admin_profiles" ADD CONSTRAINT "sm_admin_profiles_account_id_sm_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."sm_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sm_admin_items_account_status_idx" ON "sm_admin_items" USING btree ("account_id","status");--> statement-breakpoint
CREATE INDEX "sm_admin_items_send_idx" ON "sm_admin_items" USING btree ("status","send_after");--> statement-breakpoint
CREATE UNIQUE INDEX "sm_admin_items_comment_unique" ON "sm_admin_items" USING btree ("comment_id") WHERE "sm_admin_items"."comment_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "sm_admin_items_one_open_dm" ON "sm_admin_items" USING btree ("conversation_id") WHERE "sm_admin_items"."conversation_id" is not null and "sm_admin_items"."status" not in ('sent', 'skipped', 'expired');--> statement-breakpoint
CREATE UNIQUE INDEX "sm_admin_profiles_account_unique" ON "sm_admin_profiles" USING btree ("account_id");