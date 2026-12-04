CREATE TYPE "public"."bank_kind" AS ENUM('bank', 'wallet');--> statement-breakpoint
ALTER TABLE "banks" ADD COLUMN "kind" "bank_kind" DEFAULT 'bank' NOT NULL;--> statement-breakpoint
ALTER TABLE "gift_claims" ADD COLUMN "receive_bank_id" uuid;--> statement-breakpoint
ALTER TABLE "gift_claims" ADD CONSTRAINT "gift_claims_receive_bank_id_banks_id_fk" FOREIGN KEY ("receive_bank_id") REFERENCES "public"."banks"("id") ON DELETE no action ON UPDATE no action;