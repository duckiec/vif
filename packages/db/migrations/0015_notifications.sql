ALTER TABLE "notification" ADD COLUMN "recipient" text;--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "purpose" text DEFAULT 'transactional' NOT NULL;--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "locale" text DEFAULT 'fr-CA' NOT NULL;--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "max_attempts" integer DEFAULT 6 NOT NULL;--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "last_error" text;--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "delivered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
UPDATE "notification"
SET "recipient" = "payload"->>'recipient',
	"locale" = COALESCE("payload"->>'locale', 'fr-CA'),
	"purpose" = CASE WHEN "template" ILIKE '%marketing%' THEN 'marketing' ELSE 'transactional' END,
	"delivered_at" = CASE WHEN "status" = 'delivered' THEN "sent_at" ELSE NULL END,
	"next_attempt_at" = COALESCE("sent_at", "created_at"),
	"updated_at" = COALESCE("sent_at", "created_at");--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_purpose_valid" CHECK ("purpose" in ('transactional', 'marketing'));--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_attempts_non_negative" CHECK ("attempts" >= 0);--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_max_attempts_positive" CHECK ("max_attempts" > 0);--> statement-breakpoint
CREATE INDEX "notification_venue_created_idx" ON "notification" USING btree ("venue_id","created_at");--> statement-breakpoint
CREATE INDEX "notification_status_next_idx" ON "notification" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "notification_recipient_idx" ON "notification" USING btree ("tenant_id","channel","recipient");--> statement-breakpoint
CREATE INDEX "notification_provider_ref_idx" ON "notification" USING btree ("provider_ref");--> statement-breakpoint
CREATE TABLE "notification_delivery_event" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"notification_id" text,
	"provider" text NOT NULL,
	"provider_event_id" text,
	"event_type" text NOT NULL,
	"status" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_delivery_provider_valid" CHECK ("provider" in ('twilio', 'postmark'))
);--> statement-breakpoint
ALTER TABLE "notification_delivery_event" ADD CONSTRAINT "notification_delivery_event_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_delivery_event" ADD CONSTRAINT "notification_delivery_event_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_delivery_event" ADD CONSTRAINT "notification_delivery_event_notification_id_notification_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notification"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_delivery_provider_event_idx" ON "notification_delivery_event" USING btree ("provider","provider_event_id");--> statement-breakpoint
CREATE INDEX "notification_delivery_notification_idx" ON "notification_delivery_event" USING btree ("notification_id");--> statement-breakpoint
CREATE INDEX "notification_delivery_tenant_id_idx" ON "notification_delivery_event" USING btree ("tenant_id");--> statement-breakpoint
ALTER TABLE "notification_delivery_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notification_delivery_event" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "notification_delivery_event_tenant_isolation" ON "notification_delivery_event"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT ON "notification_delivery_event" TO vif_app;--> statement-breakpoint
CREATE TABLE "notification_suppression" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text,
	"guest_id" text,
	"channel" text NOT NULL,
	"recipient_normalized" text NOT NULL,
	"scope" text DEFAULT 'all' NOT NULL,
	"reason" text NOT NULL,
	"source" text DEFAULT 'staff' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_suppression_channel_valid" CHECK ("channel" in ('email', 'sms')),
	CONSTRAINT "notification_suppression_scope_valid" CHECK ("scope" in ('all', 'marketing')),
	CONSTRAINT "notification_suppression_reason_valid" CHECK ("reason" in ('stop', 'complaint', 'hard_bounce', 'manual'))
);--> statement-breakpoint
ALTER TABLE "notification_suppression" ADD CONSTRAINT "notification_suppression_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_suppression" ADD CONSTRAINT "notification_suppression_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_suppression" ADD CONSTRAINT "notification_suppression_guest_id_guest_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."guest"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_suppression_recipient_idx" ON "notification_suppression" USING btree ("tenant_id","channel","recipient_normalized","scope");--> statement-breakpoint
CREATE INDEX "notification_suppression_tenant_id_idx" ON "notification_suppression" USING btree ("tenant_id");--> statement-breakpoint
ALTER TABLE "notification_suppression" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notification_suppression" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "notification_suppression_tenant_isolation" ON "notification_suppression"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "notification_suppression" TO vif_app;
