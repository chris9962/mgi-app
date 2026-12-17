ALTER TYPE "public"."permission" ADD VALUE 'view_id_number';--> statement-breakpoint
ALTER TABLE "insurance_orders" ADD COLUMN "id_number" text DEFAULT '' NOT NULL;