CREATE TABLE "bank_done_texts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"invite" text NOT NULL,
	"gift_line" text NOT NULL,
	"thanks" text NOT NULL,
	"reward_line" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "bank_done_text_id" uuid;--> statement-breakpoint
ALTER TABLE "bank_done_texts" ADD CONSTRAINT "bank_done_texts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bank_done_texts_name" ON "bank_done_texts" USING btree (lower("name"));--> statement-breakpoint
ALTER TABLE "schools" ADD CONSTRAINT "schools_bank_done_text_id_bank_done_texts_id_fk" FOREIGN KEY ("bank_done_text_id") REFERENCES "public"."bank_done_texts"("id") ON DELETE no action ON UPDATE no action;