CREATE TABLE "realtime_event" (
	"seq" bigserial PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"event_type" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"aggregate_id" text,
	"actor_id" text,
	"trace_id" text,
	"idempotency_key" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "realtime_event" ADD CONSTRAINT "realtime_event_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "realtime_event" ADD CONSTRAINT "realtime_event_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "realtime_event" ADD CONSTRAINT "realtime_event_actor_id_app_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "realtime_event_venue_seq_idx" ON "realtime_event" USING btree ("venue_id","seq");--> statement-breakpoint
CREATE INDEX "realtime_event_tenant_created_idx" ON "realtime_event" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "realtime_event_venue_idempotency_idx" ON "realtime_event" USING btree ("venue_id","idempotency_key");--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "realtime_event" TO vif_app;--> statement-breakpoint
GRANT USAGE, SELECT ON SEQUENCE "realtime_event_seq_seq" TO vif_app;--> statement-breakpoint
ALTER TABLE "realtime_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "realtime_event" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "realtime_event_tenant_isolation" ON "realtime_event"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));
