CREATE TYPE "public"."insurance_order_status" AS ENUM('queued', 'creating', 'awaiting_certificate', 'manual_queued', 'manual_progress', 'done', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."insurance_product" AS ENUM('motorbike', 'electric', 'student');--> statement-breakpoint
CREATE TYPE "public"."zalo_status" AS ENUM('queued', 'sent', 'failed');--> statement-breakpoint
ALTER TYPE "public"."permission" ADD VALUE 'insurance';--> statement-breakpoint
CREATE TABLE "insurance_order_counters" (
	"month" text PRIMARY KEY NOT NULL,
	"last" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "insurance_order_events" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "insurance_order_events_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"order_id" uuid NOT NULL,
	"from_status" "insurance_order_status",
	"to_status" "insurance_order_status" NOT NULL,
	"user_id" uuid,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "insurance_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"voucher_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"product" "insurance_product" NOT NULL,
	"fee" integer NOT NULL,
	"sum_insured" integer NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"status" "insurance_order_status" DEFAULT 'queued' NOT NULL,
	"full_name" text NOT NULL,
	"class_name" text NOT NULL,
	"school_name" text NOT NULL,
	"phone" text NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"dob" date,
	"license_plate" text DEFAULT '' NOT NULL,
	"vehicle_type" text DEFAULT '' NOT NULL,
	"chassis_number" text DEFAULT '' NOT NULL,
	"engine_number" text DEFAULT '' NOT NULL,
	"household_size" smallint DEFAULT 0 NOT NULL,
	"policy_number" text DEFAULT '' NOT NULL,
	"policy_gcn" text DEFAULT '' NOT NULL,
	"serial_number" text DEFAULT '' NOT NULL,
	"certificate_key" text,
	"pvi_sent_at" timestamp with time zone,
	"pvi_attempts" smallint DEFAULT 0 NOT NULL,
	"certificate_attempts" integer DEFAULT 0 NOT NULL,
	"certificate_checked_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"handled_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "insurance_orders_code_unique" UNIQUE("code"),
	CONSTRAINT "insurance_orders_dates" CHECK ("insurance_orders"."end_date" > "insurance_orders"."start_date")
);
--> statement-breakpoint
CREATE TABLE "zalo_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"to_phone" text NOT NULL,
	"status" "zalo_status" DEFAULT 'queued' NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"provider_message_id" text,
	"error" text DEFAULT '' NOT NULL,
	"tried_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "zalo_messages_attempts_range" CHECK ("zalo_messages"."attempts" between 0 and 3),
	CONSTRAINT "zalo_messages_kind" CHECK ("zalo_messages"."kind" in ('voucher'))
);
--> statement-breakpoint
CREATE TABLE "zalo_tokens" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"access_token" text NOT NULL,
	"refresh_token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "zalo_tokens_single_row" CHECK ("zalo_tokens"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "sms_messages" DROP CONSTRAINT "sms_messages_customer_id_customers_id_fk";
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "address" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "dob" date;--> statement-breakpoint
ALTER TABLE "vouchers" ADD COLUMN "confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vouchers" ADD COLUMN "confirmed_by" uuid;--> statement-breakpoint
ALTER TABLE "vouchers" ADD COLUMN "message_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vouchers" ADD COLUMN "message_text" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "vouchers" ADD COLUMN "message_sender" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "insurance_order_events" ADD CONSTRAINT "insurance_order_events_order_id_insurance_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."insurance_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_order_events" ADD CONSTRAINT "insurance_order_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_orders" ADD CONSTRAINT "insurance_orders_voucher_id_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."vouchers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_orders" ADD CONSTRAINT "insurance_orders_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_orders" ADD CONSTRAINT "insurance_orders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_orders" ADD CONSTRAINT "insurance_orders_handled_by_users_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zalo_messages" ADD CONSTRAINT "zalo_messages_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "insurance_order_events_order" ON "insurance_order_events" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "insurance_orders_one_per_voucher" ON "insurance_orders" USING btree ("voucher_id") WHERE "insurance_orders"."status" <> 'cancelled';--> statement-breakpoint
CREATE INDEX "insurance_orders_customer" ON "insurance_orders" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "insurance_orders_status" ON "insurance_orders" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "insurance_orders_newest" ON "insurance_orders" USING btree ("created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "zalo_messages_customer_kind" ON "zalo_messages" USING btree ("customer_id","kind");--> statement-breakpoint
CREATE INDEX "zalo_messages_queue" ON "zalo_messages" USING btree ("status","created_at");--> statement-breakpoint
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vouchers" ADD CONSTRAINT "vouchers_confirm_complete" CHECK (("vouchers"."confirmed_at" is null) = ("vouchers"."message_at" is null) and ("vouchers"."confirmed_at" is null) = ("vouchers"."confirmed_by" is null));