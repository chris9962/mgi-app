ALTER TABLE "vouchers" DROP CONSTRAINT "vouchers_confirm_complete";--> statement-breakpoint
ALTER TABLE "vouchers" DROP CONSTRAINT "vouchers_confirmed_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "vouchers" DROP COLUMN "confirmed_at";--> statement-breakpoint
ALTER TABLE "vouchers" DROP COLUMN "confirmed_by";--> statement-breakpoint
ALTER TABLE "vouchers" DROP COLUMN "message_at";--> statement-breakpoint
ALTER TABLE "vouchers" DROP COLUMN "message_text";--> statement-breakpoint
ALTER TABLE "vouchers" DROP COLUMN "message_sender";