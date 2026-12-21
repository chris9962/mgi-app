CREATE TYPE "public"."class_source" AS ENUM('staff', 'profile');--> statement-breakpoint
CREATE TABLE "school_classes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"source" "class_source" NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "class_id" uuid;--> statement-breakpoint
ALTER TABLE "school_classes" ADD CONSTRAINT "school_classes_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_classes" ADD CONSTRAINT "school_classes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "school_classes_school_name" ON "school_classes" USING btree ("school_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "school_classes_id_school" ON "school_classes" USING btree ("id","school_id");--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_class_school_fk" FOREIGN KEY ("class_id","school_id") REFERENCES "public"."school_classes"("id","school_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customers_class" ON "customers" USING btree ("class_id");