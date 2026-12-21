CREATE TABLE "bank_idea_idea_tags" (
	"idea_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "bank_idea_idea_tags_idea_id_tag_id_pk" PRIMARY KEY("idea_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "bank_idea_tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(50) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bank_idea_tags_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "bank_idea_idea_tags" ADD CONSTRAINT "bank_idea_idea_tags_idea_id_bank_ideas_id_fk" FOREIGN KEY ("idea_id") REFERENCES "public"."bank_ideas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_idea_idea_tags" ADD CONSTRAINT "bank_idea_idea_tags_tag_id_bank_idea_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."bank_idea_tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bank_idea_idea_tags_tag_idx" ON "bank_idea_idea_tags" USING btree ("tag_id");