CREATE TYPE "public"."insured_group" AS ENUM('0407', '0408');--> statement-breakpoint
ALTER TABLE "insurance_orders" ADD COLUMN "insured_group" "insured_group" DEFAULT '0407' NOT NULL;--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "insured_group" "insured_group" DEFAULT '0407' NOT NULL;