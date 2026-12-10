ALTER TABLE "vouchers" DROP CONSTRAINT "vouchers_customer_id_unique";--> statement-breakpoint
DROP INDEX "zalo_messages_customer_kind";--> statement-breakpoint
ALTER TABLE "vouchers" ADD COLUMN "customer_bank_id" uuid;--> statement-breakpoint
ALTER TABLE "zalo_messages" ADD COLUMN "voucher_id" uuid;--> statement-breakpoint
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_customer_bank_id_customer_banks_id_fk" FOREIGN KEY ("customer_bank_id") REFERENCES "public"."customer_banks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zalo_messages" ADD CONSTRAINT "zalo_messages_voucher_id_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."vouchers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vouchers_customer" ON "vouchers" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "vouchers_customer_bank" ON "vouchers" USING btree ("customer_bank_id");--> statement-breakpoint
CREATE UNIQUE INDEX "zalo_messages_voucher" ON "zalo_messages" USING btree ("voucher_id");--> statement-breakpoint
CREATE INDEX "zalo_messages_customer" ON "zalo_messages" USING btree ("customer_id");