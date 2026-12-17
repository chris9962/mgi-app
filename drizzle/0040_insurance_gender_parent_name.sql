CREATE TYPE "public"."gender" AS ENUM('male', 'female');--> statement-breakpoint
ALTER TABLE "insurance_orders" ADD COLUMN "gender" "gender";--> statement-breakpoint
ALTER TABLE "insurance_orders" ADD COLUMN "parent_name" text DEFAULT '' NOT NULL;