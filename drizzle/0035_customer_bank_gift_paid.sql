ALTER TABLE "customer_banks" ADD COLUMN "gift_paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "customer_banks" ADD COLUMN "gift_paid_by" uuid;--> statement-breakpoint
ALTER TABLE "customer_banks" ADD CONSTRAINT "customer_banks_gift_paid_by_users_id_fk" FOREIGN KEY ("gift_paid_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;