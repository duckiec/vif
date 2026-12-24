ALTER TABLE "check_split" ADD COLUMN "kind" text DEFAULT 'amount' NOT NULL;--> statement-breakpoint
ALTER TABLE "check_split" ADD COLUMN "label" text;--> statement-breakpoint
ALTER TABLE "check_split" ADD COLUMN "subtotal_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "check_split" ADD COLUMN "discount_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "check_split" ADD COLUMN "gst_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "check_split" ADD COLUMN "qst_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "check_split" ADD COLUMN "tax_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "check_split" ADD COLUMN "service_charge_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "check_split" ADD COLUMN "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
CREATE INDEX "check_split_check_status_idx" ON "check_split" USING btree ("check_id","status");--> statement-breakpoint
ALTER TABLE "check_split" ADD CONSTRAINT "check_split_breakdown_non_negative" CHECK (subtotal_cents >= 0 AND discount_cents >= 0 AND gst_cents >= 0 AND qst_cents >= 0 AND tax_cents >= 0 AND service_charge_cents >= 0);