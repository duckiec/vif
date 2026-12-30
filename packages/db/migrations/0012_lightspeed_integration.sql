CREATE TABLE "integration_entity_map" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"provider" text NOT NULL,
	"entity_type" text NOT NULL,
	"local_id" text NOT NULL,
	"external_id" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "integration_entity_map_type_valid" CHECK (entity_type in ('category', 'menu_item', 'modifier_group', 'modifier_option', 'table', 'order', 'check'))
);
--> statement-breakpoint
CREATE TABLE "integration_job" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"provider" text NOT NULL,
	"job_type" text NOT NULL,
	"aggregate_type" text NOT NULL,
	"aggregate_id" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 6 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"result" jsonb,
	"external_ref" text,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "integration_job_status_valid" CHECK (status in ('pending', 'processing', 'succeeded', 'failed', 'dlq')),
	CONSTRAINT "integration_job_attempts_non_negative" CHECK (attempts >= 0),
	CONSTRAINT "integration_job_max_attempts_positive" CHECK (max_attempts > 0)
);
--> statement-breakpoint
CREATE TABLE "integration_oauth_token" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"provider" text NOT NULL,
	"connection_id" text NOT NULL,
	"token_ciphertext" text NOT NULL,
	"key_version" text DEFAULT 'v1' NOT NULL,
	"scopes" text DEFAULT '' NOT NULL,
	"access_expires_at" timestamp with time zone,
	"refresh_expires_at" timestamp with time zone,
	"refreshed_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "integration_sales_reconciliation" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"provider" text NOT NULL,
	"business_date" text NOT NULL,
	"status" text NOT NULL,
	"local_net_cents" integer NOT NULL,
	"remote_net_cents" integer NOT NULL,
	"local_tax_cents" integer NOT NULL,
	"remote_tax_cents" integer NOT NULL,
	"local_tips_cents" integer NOT NULL,
	"remote_tips_cents" integer NOT NULL,
	"local_total_cents" integer NOT NULL,
	"remote_total_cents" integer NOT NULL,
	"variance_bps" integer NOT NULL,
	"tolerance_bps" integer DEFAULT 100 NOT NULL,
	"discrepancies" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"readback_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "integration_sales_reconciliation_status_valid" CHECK (status in ('matched', 'discrepancy')),
	CONSTRAINT "integration_sales_reconciliation_amounts_non_negative" CHECK (local_net_cents >= 0 AND remote_net_cents >= 0 AND local_tax_cents >= 0 AND remote_tax_cents >= 0 AND local_tips_cents >= 0 AND remote_tips_cents >= 0 AND local_total_cents >= 0 AND remote_total_cents >= 0 AND variance_bps >= 0 AND tolerance_bps >= 0)
);
--> statement-breakpoint
ALTER TABLE "integration_entity_map" ADD CONSTRAINT "integration_entity_map_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_entity_map" ADD CONSTRAINT "integration_entity_map_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_job" ADD CONSTRAINT "integration_job_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_job" ADD CONSTRAINT "integration_job_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_oauth_token" ADD CONSTRAINT "integration_oauth_token_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_oauth_token" ADD CONSTRAINT "integration_oauth_token_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_oauth_token" ADD CONSTRAINT "integration_oauth_token_connection_id_integration_connection_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."integration_connection"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_sales_reconciliation" ADD CONSTRAINT "integration_sales_reconciliation_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_sales_reconciliation" ADD CONSTRAINT "integration_sales_reconciliation_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "integration_entity_map_local_idx" ON "integration_entity_map" USING btree ("venue_id","provider","entity_type","local_id");--> statement-breakpoint
CREATE UNIQUE INDEX "integration_entity_map_external_idx" ON "integration_entity_map" USING btree ("venue_id","provider","entity_type","external_id");--> statement-breakpoint
CREATE INDEX "integration_entity_map_tenant_id_idx" ON "integration_entity_map" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "integration_job_idempotency_idx" ON "integration_job" USING btree ("venue_id","provider","idempotency_key");--> statement-breakpoint
CREATE INDEX "integration_job_venue_status_idx" ON "integration_job" USING btree ("venue_id","provider","status");--> statement-breakpoint
CREATE INDEX "integration_job_due_idx" ON "integration_job" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "integration_job_tenant_id_idx" ON "integration_job" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "integration_oauth_token_connection_idx" ON "integration_oauth_token" USING btree ("connection_id");--> statement-breakpoint
CREATE UNIQUE INDEX "integration_oauth_token_venue_provider_idx" ON "integration_oauth_token" USING btree ("venue_id","provider");--> statement-breakpoint
CREATE INDEX "integration_oauth_token_tenant_id_idx" ON "integration_oauth_token" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "integration_sales_reconciliation_date_idx" ON "integration_sales_reconciliation" USING btree ("venue_id","provider","business_date");--> statement-breakpoint
CREATE INDEX "integration_sales_reconciliation_tenant_id_idx" ON "integration_sales_reconciliation" USING btree ("tenant_id");
--> statement-breakpoint
ALTER TABLE "integration_entity_map" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "integration_entity_map" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "integration_entity_map_tenant_isolation" ON "integration_entity_map"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "integration_entity_map" TO vif_app;--> statement-breakpoint
ALTER TABLE "integration_job" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "integration_job" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "integration_job_tenant_isolation" ON "integration_job"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "integration_job" TO vif_app;--> statement-breakpoint
ALTER TABLE "integration_oauth_token" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "integration_oauth_token" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "integration_oauth_token_tenant_isolation" ON "integration_oauth_token"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "integration_oauth_token" TO vif_app;--> statement-breakpoint
ALTER TABLE "integration_sales_reconciliation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "integration_sales_reconciliation" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "integration_sales_reconciliation_tenant_isolation" ON "integration_sales_reconciliation"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "integration_sales_reconciliation" TO vif_app;
