ALTER TABLE "guest" ADD COLUMN "legal_hold" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "guest" ADD COLUMN "legal_hold_reason" text;--> statement-breakpoint
ALTER TABLE "guest" ADD COLUMN "legal_hold_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "guest_tenant_legal_hold_idx" ON "guest" USING btree ("tenant_id","legal_hold");
