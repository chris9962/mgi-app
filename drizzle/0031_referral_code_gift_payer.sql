CREATE TYPE "public"."gift_payer" AS ENUM('company', 'bank');--> statement-breakpoint
ALTER TABLE "referral_codes" ADD COLUMN "gift_payer" "gift_payer" DEFAULT 'company' NOT NULL;