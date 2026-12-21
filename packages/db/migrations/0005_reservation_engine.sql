CREATE TABLE "reservation_pacing_rule" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"day_of_week" integer,
	"service" text DEFAULT 'dinner' NOT NULL,
	"start_minute" integer DEFAULT 1020 NOT NULL,
	"end_minute" integer DEFAULT 1320 NOT NULL,
	"slot_minutes" integer DEFAULT 15 NOT NULL,
	"max_covers" integer DEFAULT 16 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reservation_pacing_rule_day_range" CHECK (day_of_week IS NULL OR (day_of_week >= 0 AND day_of_week <= 6)),
	CONSTRAINT "reservation_pacing_rule_minutes_range" CHECK (start_minute >= 0 AND end_minute <= 1440 AND start_minute < end_minute),
	CONSTRAINT "reservation_pacing_rule_slot_positive" CHECK (slot_minutes > 0),
	CONSTRAINT "reservation_pacing_rule_max_covers_positive" CHECK (max_covers > 0)
);
--> statement-breakpoint
ALTER TABLE "reservation" ADD COLUMN "table_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "reservation" ADD COLUMN "public_code" text;--> statement-breakpoint
ALTER TABLE "reservation" ADD COLUMN "manage_token_hash" text;--> statement-breakpoint
ALTER TABLE "reservation" ADD COLUMN "approved_by" text;--> statement-breakpoint
ALTER TABLE "reservation" ADD COLUMN "approval_reason" text;--> statement-breakpoint
ALTER TABLE "reservation" ADD COLUMN "override_reason" text;--> statement-breakpoint
ALTER TABLE "reservation" ADD COLUMN "deposit_required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "reservation" ADD COLUMN "service_charge_bps" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reservation" ADD COLUMN "no_show_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservation" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservation" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "reservation" ADD COLUMN "confirmation_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservation" ADD COLUMN "reminder_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "venue" ADD COLUMN "slug" text;--> statement-breakpoint
ALTER TABLE "venue" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD COLUMN "actual_wait_min" integer;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD COLUMN "called_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "reservation_pacing_rule" ADD CONSTRAINT "reservation_pacing_rule_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservation_pacing_rule" ADD CONSTRAINT "reservation_pacing_rule_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reservation_pacing_rule_venue_idx" ON "reservation_pacing_rule" USING btree ("venue_id","day_of_week","service");--> statement-breakpoint
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_approved_by_app_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reservation_venue_public_code_idx" ON "reservation" USING btree ("venue_id","public_code");--> statement-breakpoint
CREATE UNIQUE INDEX "venue_slug_unique_idx" ON "venue" USING btree ("slug");--> statement-breakpoint
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_duration_positive" CHECK (duration_min > 0);--> statement-breakpoint
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_service_charge_bps_range" CHECK (service_charge_bps >= 0 AND service_charge_bps <= 10000);--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_actual_wait_non_negative" CHECK (actual_wait_min IS NULL OR actual_wait_min >= 0);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "reservation_pacing_rule" TO vif_app;--> statement-breakpoint
ALTER TABLE "reservation_pacing_rule" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reservation_pacing_rule" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "reservation_pacing_rule_tenant_isolation" ON "reservation_pacing_rule"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
UPDATE "venue" SET "slug" = 'maison-orme', "address" = '4218, rue Saint-Denis, Montréal (Québec) H2J 2K8'
	WHERE "id" = 'ven_maison_orme' AND ("slug" IS NULL OR "address" IS NULL);--> statement-breakpoint
UPDATE "venue" SET "slug" = 'maison-orme-formation', "address" = '4218, rue Saint-Denis, Montréal (Québec) H2J 2K8'
	WHERE "id" = 'ven_maison_orme_training' AND ("slug" IS NULL OR "address" IS NULL);--> statement-breakpoint
UPDATE "venue" SET "slug" = 'bistro-test', "address" = '100, rue de la Démo, Montréal (Québec) H2X 1Y1'
	WHERE "id" = 'ven_bistro_demo' AND ("slug" IS NULL OR "address" IS NULL);
