-- Sửa tay: drizzle-kit sinh ADD COLUMN "phone" NOT NULL, hỏng trên bảng có dòng; cột SĐT cũ đổi tên để giữ dữ liệu.
ALTER TABLE "customers" RENAME COLUMN "parent_phone" TO "phone";--> statement-breakpoint
ALTER INDEX "customers_parent_phone" RENAME TO "customers_phone";--> statement-breakpoint
ALTER TABLE "customers" RENAME CONSTRAINT "customers_parent_phone_format" TO "customers_phone_format";--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "parent_phone" text;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_parent_phone_format" CHECK ("customers"."parent_phone" is null or "customers"."parent_phone" ~ '^0[0-9]{9}$');
