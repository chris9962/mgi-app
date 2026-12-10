DROP TABLE "customer_existing_banks" CASCADE;--> statement-breakpoint
ALTER TABLE "customers" ALTER COLUMN "status" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "customers" ALTER COLUMN "status" SET DEFAULT 'new'::text;--> statement-breakpoint
DROP TYPE "public"."customer_status";--> statement-breakpoint
CREATE TYPE "public"."customer_status" AS ENUM('new', 'banks_selected', 'pending_review', 'reviewed');--> statement-breakpoint
ALTER TABLE "customers" ALTER COLUMN "status" SET DEFAULT 'new'::"public"."customer_status";--> statement-breakpoint
ALTER TABLE "customers" ALTER COLUMN "status" SET DATA TYPE "public"."customer_status" USING "status"::"public"."customer_status";