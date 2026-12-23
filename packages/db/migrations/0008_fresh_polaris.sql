CREATE TABLE "approval" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"purpose" text NOT NULL,
	"requested_by" text,
	"approved_by" text,
	"reason" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_send" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"order_id" text NOT NULL,
	"table_session_id" text NOT NULL,
	"actor_id" text,
	"idempotency_key" text NOT NULL,
	"request_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app_user" ADD COLUMN "approval_pin_hash" text;--> statement-breakpoint
ALTER TABLE "order_item" ADD COLUMN "order_send_id" text;--> statement-breakpoint
ALTER TABLE "approval" ADD CONSTRAINT "approval_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval" ADD CONSTRAINT "approval_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval" ADD CONSTRAINT "approval_requested_by_app_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval" ADD CONSTRAINT "approval_approved_by_app_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_send" ADD CONSTRAINT "order_send_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_send" ADD CONSTRAINT "order_send_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_send" ADD CONSTRAINT "order_send_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_send" ADD CONSTRAINT "order_send_table_session_id_table_session_id_fk" FOREIGN KEY ("table_session_id") REFERENCES "public"."table_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_send" ADD CONSTRAINT "order_send_actor_id_app_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "approval_venue_purpose_created_idx" ON "approval" USING btree ("venue_id","purpose","created_at");--> statement-breakpoint
CREATE INDEX "approval_approved_by_idx" ON "approval" USING btree ("approved_by");--> statement-breakpoint
CREATE INDEX "approval_tenant_id_idx" ON "approval" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "order_send_venue_idempotency_idx" ON "order_send" USING btree ("venue_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "order_send_order_id_idx" ON "order_send" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_send_table_session_id_idx" ON "order_send" USING btree ("table_session_id");--> statement-breakpoint
ALTER TABLE "order_item" ADD CONSTRAINT "order_item_order_send_id_order_send_id_fk" FOREIGN KEY ("order_send_id") REFERENCES "public"."order_send"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_item_order_send_id_idx" ON "order_item" USING btree ("order_send_id");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "approval" TO vif_app;--> statement-breakpoint
ALTER TABLE "approval" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "approval" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "approval_tenant_isolation" ON "approval"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "order_send" TO vif_app;--> statement-breakpoint
ALTER TABLE "order_send" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "order_send" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "order_send_tenant_isolation" ON "order_send"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));