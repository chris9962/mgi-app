DROP INDEX "zalo_messages_voucher";--> statement-breakpoint
CREATE UNIQUE INDEX "zalo_messages_voucher_queued" ON "zalo_messages" USING btree ("voucher_id") WHERE "zalo_messages"."status" = 'queued';--> statement-breakpoint
CREATE INDEX "zalo_messages_voucher" ON "zalo_messages" USING btree ("voucher_id","created_at");