ALTER TYPE "public"."permission" ADD VALUE 'view_id_number';--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "id_number" text;--> statement-breakpoint
ALTER TABLE "insurance_orders" ADD COLUMN "id_number" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_id_number_format" CHECK ("customers"."id_number" is null or "customers"."id_number" ~ '^[0-9]{12}$');