CREATE TABLE "payment_intent" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"check_id" text NOT NULL,
	"provider" text DEFAULT 'moneris' NOT NULL,
	"terminal_id" text,
	"idempotency_key" text NOT NULL,
	"request_hash" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"tip_cents" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'sent' NOT NULL,
	"provider_ref" text,
	"auth_code" text,
	"failure_code" text,
	"failure_message" text,
	"manual_reference" text,
	"payment_id" text,
	"status_history" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_intent_amounts_valid" CHECK (amount_cents > 0 AND tip_cents >= 0),
	CONSTRAINT "payment_intent_status_valid" CHECK (status in ('pending', 'sent', 'waiting', 'approved', 'declined', 'timeout', 'queued_offline', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "payment_refund" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"payment_id" text NOT NULL,
	"check_id" text NOT NULL,
	"provider" text DEFAULT 'moneris' NOT NULL,
	"provider_ref" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"request_hash" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"tip_cents" integer DEFAULT 0 NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'approved' NOT NULL,
	"auth_code" text,
	"requested_by" text,
	"approved_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_refund_amounts_valid" CHECK (amount_cents > 0 AND tip_cents >= 0 AND tip_cents <= amount_cents),
	CONSTRAINT "payment_refund_status_valid" CHECK (status in ('approved', 'declined', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "payment_settlement" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"provider" text DEFAULT 'moneris' NOT NULL,
	"business_date" text NOT NULL,
	"batch_ref" text NOT NULL,
	"status" text NOT NULL,
	"remote_gross_cents" integer NOT NULL,
	"remote_refund_cents" integer NOT NULL,
	"remote_net_cents" integer NOT NULL,
	"remote_tips_cents" integer DEFAULT 0 NOT NULL,
	"local_gross_cents" integer NOT NULL,
	"local_refund_cents" integer NOT NULL,
	"local_net_cents" integer NOT NULL,
	"local_tips_cents" integer DEFAULT 0 NOT NULL,
	"pos_sales_cents" integer,
	"variance_cents" integer NOT NULL,
	"tolerance_cents" integer DEFAULT 1 NOT NULL,
	"discrepancies" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"readback_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_settlement_status_valid" CHECK (status in ('matched', 'discrepancy')),
	CONSTRAINT "payment_settlement_amounts_valid" CHECK (remote_gross_cents >= 0 AND remote_refund_cents >= 0 AND remote_net_cents >= 0 AND remote_tips_cents >= 0 AND local_gross_cents >= 0 AND local_refund_cents >= 0 AND local_net_cents >= 0 AND local_tips_cents >= 0 AND (pos_sales_cents IS NULL OR pos_sales_cents >= 0) AND tolerance_cents >= 0)
);
--> statement-breakpoint
CREATE TABLE "payment_terminal" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"provider" text DEFAULT 'moneris' NOT NULL,
	"terminal_id" text NOT NULL,
	"label" text NOT NULL,
	"status" text DEFAULT 'paired' NOT NULL,
	"health" text DEFAULT 'unknown' NOT NULL,
	"sandbox_outcome" text DEFAULT 'approved' NOT NULL,
	"last_health_check_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_terminal_status_valid" CHECK (status in ('paired', 'unpaired')),
	CONSTRAINT "payment_terminal_health_valid" CHECK (health in ('healthy', 'degraded', 'offline', 'unknown')),
	CONSTRAINT "payment_terminal_sandbox_outcome_valid" CHECK (sandbox_outcome in ('approved', 'declined', 'timeout', 'offline'))
);
--> statement-breakpoint
ALTER TABLE "payment_intent" ADD CONSTRAINT "payment_intent_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_intent" ADD CONSTRAINT "payment_intent_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_intent" ADD CONSTRAINT "payment_intent_check_id_check_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."check"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_intent" ADD CONSTRAINT "payment_intent_payment_id_payment_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payment"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_refund" ADD CONSTRAINT "payment_refund_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_refund" ADD CONSTRAINT "payment_refund_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_refund" ADD CONSTRAINT "payment_refund_payment_id_payment_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_refund" ADD CONSTRAINT "payment_refund_check_id_check_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."check"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_refund" ADD CONSTRAINT "payment_refund_requested_by_app_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_refund" ADD CONSTRAINT "payment_refund_approved_by_app_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_settlement" ADD CONSTRAINT "payment_settlement_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_settlement" ADD CONSTRAINT "payment_settlement_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_terminal" ADD CONSTRAINT "payment_terminal_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_terminal" ADD CONSTRAINT "payment_terminal_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_intent_venue_idempotency_idx" ON "payment_intent" USING btree ("venue_id","provider","idempotency_key");--> statement-breakpoint
CREATE INDEX "payment_intent_check_id_idx" ON "payment_intent" USING btree ("check_id");--> statement-breakpoint
CREATE INDEX "payment_intent_venue_status_idx" ON "payment_intent" USING btree ("venue_id","provider","status");--> statement-breakpoint
CREATE INDEX "payment_intent_provider_ref_idx" ON "payment_intent" USING btree ("venue_id","provider","provider_ref");--> statement-breakpoint
CREATE INDEX "payment_intent_tenant_id_idx" ON "payment_intent" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_refund_venue_idempotency_idx" ON "payment_refund" USING btree ("venue_id","provider","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_refund_provider_ref_idx" ON "payment_refund" USING btree ("venue_id","provider","provider_ref");--> statement-breakpoint
CREATE INDEX "payment_refund_payment_id_idx" ON "payment_refund" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "payment_refund_venue_created_idx" ON "payment_refund" USING btree ("venue_id","created_at");--> statement-breakpoint
CREATE INDEX "payment_refund_tenant_id_idx" ON "payment_refund" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_settlement_venue_date_idx" ON "payment_settlement" USING btree ("venue_id","provider","business_date");--> statement-breakpoint
CREATE INDEX "payment_settlement_tenant_id_idx" ON "payment_settlement" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_terminal_venue_terminal_idx" ON "payment_terminal" USING btree ("venue_id","provider","terminal_id");--> statement-breakpoint
CREATE INDEX "payment_terminal_tenant_id_idx" ON "payment_terminal" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "payment_terminal_venue_status_idx" ON "payment_terminal" USING btree ("venue_id","status","health");
--> statement-breakpoint
ALTER TABLE "payment_terminal" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payment_terminal" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "payment_terminal_tenant_isolation" ON "payment_terminal"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "payment_terminal" TO vif_app;--> statement-breakpoint
ALTER TABLE "payment_intent" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payment_intent" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "payment_intent_tenant_isolation" ON "payment_intent"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "payment_intent" TO vif_app;--> statement-breakpoint
ALTER TABLE "payment_refund" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payment_refund" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "payment_refund_tenant_isolation" ON "payment_refund"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "payment_refund" TO vif_app;--> statement-breakpoint
ALTER TABLE "payment_settlement" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payment_settlement" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "payment_settlement_tenant_isolation" ON "payment_settlement"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "payment_settlement" TO vif_app;
