ALTER TABLE "sync_conflict" ADD COLUMN "entity_id" text;--> statement-breakpoint
ALTER TABLE "sync_conflict" ADD COLUMN "aggregate_type" text;--> statement-breakpoint
ALTER TABLE "sync_conflict" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
ALTER TABLE "sync_conflict" ADD COLUMN "details" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_conflict" ADD COLUMN "resolution_note" text;--> statement-breakpoint
ALTER TABLE "sync_conflict" ADD COLUMN "resolved_by" text;--> statement-breakpoint
ALTER TABLE "sync_conflict" ADD COLUMN "resolved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sync_conflict" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_outbox" ADD COLUMN "origin" text DEFAULT 'server' NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_outbox" ADD COLUMN "device_id" text;--> statement-breakpoint
ALTER TABLE "sync_outbox" ADD COLUMN "response" jsonb;--> statement-breakpoint
ALTER TABLE "sync_outbox" ADD COLUMN "max_attempts" integer DEFAULT 6 NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_outbox" ADD COLUMN "next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "sync_outbox" ADD COLUMN "synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sync_outbox" ADD COLUMN "dead_lettered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sync_conflict" ADD CONSTRAINT "sync_conflict_resolved_by_app_user_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sync_conflict_venue_resolution_idx" ON "sync_conflict" USING btree ("venue_id","resolution");--> statement-breakpoint
CREATE INDEX "sync_outbox_status_next_attempt_idx" ON "sync_outbox" USING btree ("status","next_attempt_at");--> statement-breakpoint
ALTER TABLE "sync_outbox" ADD CONSTRAINT "sync_outbox_max_attempts_positive" CHECK (max_attempts > 0);