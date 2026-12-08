CREATE TABLE "bank_guides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bank_id" uuid NOT NULL,
	"name" text NOT NULL,
	"steps" jsonb,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"removed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "bank_guides" ADD CONSTRAINT "bank_guides_bank_id_banks_id_fk" FOREIGN KEY ("bank_id") REFERENCES "public"."banks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bank_guides_bank" ON "bank_guides" USING btree ("bank_id");--> statement-breakpoint
-- Mỗi ngân hàng: hướng dẫn 4 bước đang có thành hướng dẫn mặc định Không nhập mã (chốt 2026-12-08), giữ link tải app và clip; bước 2 như newBankGuide ở src/lib/guideSteps.ts.
INSERT INTO "bank_guides" ("bank_id", "name", "steps")
SELECT "id",
  'Không nhập mã',
  CASE WHEN "guide_steps" IS NULL THEN jsonb_build_object(
    'download', jsonb_build_object('title', CASE WHEN NULLIF("app_name", '') IS NULL THEN 'Tải ứng dụng' ELSE 'Tải ứng dụng ' || "app_name" END,
      'description', '', 'linkKind', 'one', 'url', '', 'appStoreUrl', '', 'googlePlayUrl', ''),
    'code', jsonb_build_object('title', 'Quét QR mở tài khoản', 'description', '', 'showCode', false),
    'clip', jsonb_build_object('title', 'Đăng ký tài khoản trong app', 'description', '', 'clipKey', NULL, 'clipName', NULL))
  ELSE jsonb_set("guide_steps", '{code}', ("guide_steps" -> 'code') || '{"title": "Quét QR mở tài khoản", "showCode": false}'::jsonb) END
FROM "banks";--> statement-breakpoint
ALTER TABLE "bank_photo_slots" ADD COLUMN "guide_id" uuid;--> statement-breakpoint
ALTER TABLE "customer_banks" ADD COLUMN "guide_id" uuid;--> statement-breakpoint
ALTER TABLE "referral_codes" ADD COLUMN "guide_id" uuid;--> statement-breakpoint
UPDATE "bank_photo_slots" s SET "guide_id" = g."id" FROM "bank_guides" g WHERE g."bank_id" = s."bank_id";--> statement-breakpoint
UPDATE "referral_codes" c SET "guide_id" = g."id" FROM "bank_guides" g WHERE g."bank_id" = c."bank_id";--> statement-breakpoint
UPDATE "customer_banks" cb SET "guide_id" = c."guide_id" FROM "referral_codes" c WHERE c."id" = cb."referral_code_id";--> statement-breakpoint
ALTER TABLE "bank_photo_slots" ALTER COLUMN "guide_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "customer_banks" ALTER COLUMN "guide_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "referral_codes" ALTER COLUMN "guide_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "bank_photo_slots" ADD CONSTRAINT "bank_photo_slots_guide_id_bank_guides_id_fk" FOREIGN KEY ("guide_id") REFERENCES "public"."bank_guides"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_banks" ADD CONSTRAINT "customer_banks_guide_id_bank_guides_id_fk" FOREIGN KEY ("guide_id") REFERENCES "public"."bank_guides"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referral_codes" ADD CONSTRAINT "referral_codes_guide_id_bank_guides_id_fk" FOREIGN KEY ("guide_id") REFERENCES "public"."bank_guides"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bank_photo_slots_guide" ON "bank_photo_slots" USING btree ("guide_id");
