CREATE TABLE "daily_close" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"business_date" text NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'closed' NOT NULL,
	"snapshot" jsonb NOT NULL,
	"snapshot_hash" text NOT NULL,
	"expected_cash_cents" integer NOT NULL,
	"counted_cash_cents" integer NOT NULL,
	"cash_variance_cents" integer NOT NULL,
	"expected_card_cents" integer NOT NULL,
	"card_batch_cents" integer NOT NULL,
	"card_variance_cents" integer NOT NULL,
	"total_variance_cents" integer NOT NULL,
	"variance_reason" text,
	"notes" text,
	"closed_by" text,
	"closed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reopened_by" text,
	"reopened_at" timestamp with time zone,
	"reopen_reason" text,
	"reopen_approval_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "daily_close_status_valid" CHECK (status in ('closed', 'reopened')),
	CONSTRAINT "daily_close_revision_positive" CHECK (revision > 0),
	CONSTRAINT "daily_close_amounts_valid" CHECK (expected_cash_cents >= 0 AND counted_cash_cents >= 0 AND expected_card_cents >= 0 AND card_batch_cents >= 0),
	CONSTRAINT "daily_close_reopen_fields_valid" CHECK (
		(status = 'closed' AND reopened_by IS NULL AND reopened_at IS NULL AND reopen_reason IS NULL AND reopen_approval_id IS NULL)
		OR (status = 'reopened' AND reopened_at IS NOT NULL AND reopen_reason IS NOT NULL AND length(trim(reopen_reason)) >= 3)
	)
);
--> statement-breakpoint
ALTER TABLE "daily_close" ADD CONSTRAINT "daily_close_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_close" ADD CONSTRAINT "daily_close_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_close" ADD CONSTRAINT "daily_close_closed_by_app_user_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_close" ADD CONSTRAINT "daily_close_reopened_by_app_user_id_fk" FOREIGN KEY ("reopened_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_close" ADD CONSTRAINT "daily_close_reopen_approval_id_approval_id_fk" FOREIGN KEY ("reopen_approval_id") REFERENCES "public"."approval"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "daily_close_venue_date_revision_idx" ON "daily_close" USING btree ("venue_id","business_date","revision");--> statement-breakpoint
CREATE UNIQUE INDEX "daily_close_one_active_idx" ON "daily_close" USING btree ("venue_id","business_date") WHERE status = 'closed';--> statement-breakpoint
CREATE INDEX "daily_close_venue_date_idx" ON "daily_close" USING btree ("venue_id","business_date");--> statement-breakpoint
CREATE INDEX "daily_close_tenant_id_idx" ON "daily_close" USING btree ("tenant_id");--> statement-breakpoint
CREATE OR REPLACE FUNCTION vif_daily_close_immutable() RETURNS trigger AS $$
BEGIN
	IF OLD.status = 'reopened' THEN
		RAISE EXCEPTION 'daily_close rows are final after reopening';
	END IF;
	IF NEW.status <> 'reopened' THEN
		RAISE EXCEPTION 'daily_close updates may only reopen a closed service day';
	END IF;
	IF NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
		OR NEW.venue_id IS DISTINCT FROM OLD.venue_id
		OR NEW.business_date IS DISTINCT FROM OLD.business_date
		OR NEW.revision IS DISTINCT FROM OLD.revision
		OR NEW.snapshot IS DISTINCT FROM OLD.snapshot
		OR NEW.snapshot_hash IS DISTINCT FROM OLD.snapshot_hash
		OR NEW.expected_cash_cents IS DISTINCT FROM OLD.expected_cash_cents
		OR NEW.counted_cash_cents IS DISTINCT FROM OLD.counted_cash_cents
		OR NEW.cash_variance_cents IS DISTINCT FROM OLD.cash_variance_cents
		OR NEW.expected_card_cents IS DISTINCT FROM OLD.expected_card_cents
		OR NEW.card_batch_cents IS DISTINCT FROM OLD.card_batch_cents
		OR NEW.card_variance_cents IS DISTINCT FROM OLD.card_variance_cents
		OR NEW.total_variance_cents IS DISTINCT FROM OLD.total_variance_cents
		OR NEW.variance_reason IS DISTINCT FROM OLD.variance_reason
		OR NEW.notes IS DISTINCT FROM OLD.notes
		OR NEW.closed_by IS DISTINCT FROM OLD.closed_by
		OR NEW.closed_at IS DISTINCT FROM OLD.closed_at
		OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
		RAISE EXCEPTION 'daily_close snapshot is immutable';
	END IF;
	NEW.updated_at = now();
	RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "daily_close_immutable_trigger"
	BEFORE UPDATE ON "daily_close"
	FOR EACH ROW EXECUTE FUNCTION vif_daily_close_immutable();--> statement-breakpoint
ALTER TABLE "daily_close" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "daily_close" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "daily_close_tenant_isolation" ON "daily_close"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "daily_close" TO vif_app;
