CREATE TABLE "ops_hub_heartbeat" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"instance_id" text NOT NULL,
	"instance_name" text,
	"version" text,
	"status" text DEFAULT 'unknown' NOT NULL,
	"sync_lag_ms" integer DEFAULT 0 NOT NULL,
	"checks" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"reported_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ops_hub_heartbeat_status_valid" CHECK ("status" in ('ok', 'degraded', 'offline', 'unknown')),
	CONSTRAINT "ops_hub_heartbeat_sync_lag_non_negative" CHECK ("sync_lag_ms" >= 0)
);--> statement-breakpoint
ALTER TABLE "ops_hub_heartbeat" ADD CONSTRAINT "ops_hub_heartbeat_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_hub_heartbeat" ADD CONSTRAINT "ops_hub_heartbeat_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ops_hub_heartbeat_venue_instance_idx" ON "ops_hub_heartbeat" USING btree ("venue_id","instance_id");--> statement-breakpoint
CREATE INDEX "ops_hub_heartbeat_venue_seen_idx" ON "ops_hub_heartbeat" USING btree ("venue_id","last_seen_at");--> statement-breakpoint
CREATE INDEX "ops_hub_heartbeat_tenant_id_idx" ON "ops_hub_heartbeat" USING btree ("tenant_id");--> statement-breakpoint
ALTER TABLE "ops_hub_heartbeat" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ops_hub_heartbeat" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "ops_hub_heartbeat_tenant_isolation" ON "ops_hub_heartbeat"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "ops_hub_heartbeat" TO vif_app;--> statement-breakpoint
CREATE TABLE "ops_alert" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"rule_id" text NOT NULL,
	"severity" text DEFAULT 'warning' NOT NULL,
	"status" text DEFAULT 'fired' NOT NULL,
	"value" integer DEFAULT 0 NOT NULL,
	"threshold" integer DEFAULT 0 NOT NULL,
	"metrics" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurrences" integer DEFAULT 1 NOT NULL,
	"first_fired_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_fired_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ops_alert_severity_valid" CHECK ("severity" in ('warning', 'critical')),
	CONSTRAINT "ops_alert_status_valid" CHECK ("status" in ('fired', 'resolved')),
	CONSTRAINT "ops_alert_occurrences_positive" CHECK ("occurrences" > 0)
);--> statement-breakpoint
ALTER TABLE "ops_alert" ADD CONSTRAINT "ops_alert_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_alert" ADD CONSTRAINT "ops_alert_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ops_alert_venue_rule_idx" ON "ops_alert" USING btree ("venue_id","rule_id");--> statement-breakpoint
CREATE INDEX "ops_alert_venue_status_idx" ON "ops_alert" USING btree ("venue_id","status","severity");--> statement-breakpoint
CREATE INDEX "ops_alert_tenant_id_idx" ON "ops_alert" USING btree ("tenant_id");--> statement-breakpoint
ALTER TABLE "ops_alert" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ops_alert" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "ops_alert_tenant_isolation" ON "ops_alert"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "ops_alert" TO vif_app;
