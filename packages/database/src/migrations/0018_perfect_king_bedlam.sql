-- Akun Sosial Media: accounts become a registry of their own. Ideas (batches) link to an
-- account per platform; Data Collection and PM HQ campaigns refer to the account itself.
-- Existing data is carried over: no account needs to be reconnected.
ALTER TYPE "public"."pm_sm_campaign_status" ADD VALUE 'waiting_account' BEFORE 'running';--> statement-breakpoint
CREATE TABLE "sm_account_holds" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"holder_ref" varchar(100) NOT NULL,
	"label" varchar(300) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sm_account_holds_holderRef_unique" UNIQUE("holder_ref")
);
--> statement-breakpoint
CREATE TABLE "sm_batch_accounts" (
	"batch_id" uuid NOT NULL,
	"platform" "sm_platform" NOT NULL,
	"account_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- Tokens stay encrypted with their former idea id as associated data.
ALTER TABLE "sm_accounts" ADD COLUMN "credentials_scope" varchar(64);--> statement-breakpoint
UPDATE "sm_accounts" SET "credentials_scope" = "batch_id"::text;--> statement-breakpoint
ALTER TABLE "sm_accounts" ALTER COLUMN "credentials_scope" SET NOT NULL;--> statement-breakpoint
INSERT INTO "sm_batch_accounts" ("batch_id", "platform", "account_id", "created_at")
	SELECT "batch_id", "platform", "id", "created_at" FROM "sm_accounts";--> statement-breakpoint
-- Collected comments/DMs follow their account.
ALTER TABLE "sm_collection_sources" ADD COLUMN "account_id" uuid;--> statement-breakpoint
UPDATE "sm_collection_sources" s SET "account_id" = a."id"
	FROM "sm_accounts" a
	WHERE a."platform" = s."platform" AND a."external_account_id" = s."external_account_id";--> statement-breakpoint
DELETE FROM "sm_collection_sources" WHERE "account_id" IS NULL;--> statement-breakpoint
DELETE FROM "sm_collection_sources" s USING "sm_collection_sources" newer
	WHERE s."account_id" = newer."account_id" AND s."id" <> newer."id"
	AND (s."updated_at", s."id") < (newer."updated_at", newer."id");--> statement-breakpoint
ALTER TABLE "sm_collection_sources" ALTER COLUMN "account_id" SET NOT NULL;--> statement-breakpoint
-- Campaigns point at the account of the idea they used; active ones keep it reserved.
ALTER TABLE "pm_sm_campaigns" ADD COLUMN "account_id" uuid;--> statement-breakpoint
UPDATE "pm_sm_campaigns" c SET "account_id" = a."id"
	FROM "sm_accounts" a
	WHERE a."batch_id" = c."publisher_batch_id" AND a."platform" = 'instagram';--> statement-breakpoint
INSERT INTO "sm_account_holds" ("account_id", "holder_ref", "label")
	SELECT DISTINCT ON (c."account_id") c."account_id", 'pm-campaign:' || c."id", 'campaign "' || left(p."title", 270) || '"'
	FROM "pm_sm_campaigns" c JOIN "pm_projects" p ON p."id" = c."project_id"
	WHERE c."account_id" IS NOT NULL AND c."status" IN ('strategy_drafting', 'strategy_review', 'running')
	ORDER BY c."account_id", c."created_at" DESC;--> statement-breakpoint
ALTER TABLE "sm_accounts" DROP CONSTRAINT "sm_accounts_batch_id_sm_batches_id_fk";
--> statement-breakpoint
ALTER TABLE "sm_collection_sources" DROP CONSTRAINT "sm_collection_sources_batch_id_sm_batches_id_fk";
--> statement-breakpoint
DROP INDEX "pm_sm_campaigns_one_active_per_account";--> statement-breakpoint
DROP INDEX "sm_accounts_batch_platform_unique";--> statement-breakpoint
DROP INDEX "sm_collection_sources_account_unique";--> statement-breakpoint
ALTER TABLE "sm_account_holds" ADD CONSTRAINT "sm_account_holds_account_id_sm_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."sm_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sm_batch_accounts" ADD CONSTRAINT "sm_batch_accounts_batch_id_sm_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."sm_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sm_batch_accounts" ADD CONSTRAINT "sm_batch_accounts_account_id_sm_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."sm_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sm_batch_accounts_batch_platform_unique" ON "sm_batch_accounts" USING btree ("batch_id","platform");--> statement-breakpoint
CREATE INDEX "sm_batch_accounts_account_idx" ON "sm_batch_accounts" USING btree ("account_id");--> statement-breakpoint
ALTER TABLE "sm_collection_sources" ADD CONSTRAINT "sm_collection_sources_account_id_sm_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."sm_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sm_collection_sources_account_unique" ON "sm_collection_sources" USING btree ("account_id");--> statement-breakpoint
ALTER TABLE "pm_sm_campaigns" DROP COLUMN "publisher_batch_id";--> statement-breakpoint
ALTER TABLE "sm_accounts" DROP COLUMN "batch_id";--> statement-breakpoint
ALTER TABLE "sm_collection_sources" DROP COLUMN "batch_id";
