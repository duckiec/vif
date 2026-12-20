CREATE TABLE "feature_flag" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"key" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"rules" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "feature_flag" ADD CONSTRAINT "feature_flag_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "feature_flag_tenant_key_idx" ON "feature_flag" USING btree ("tenant_id","key");--> statement-breakpoint
CREATE INDEX "feature_flag_tenant_id_idx" ON "feature_flag" USING btree ("tenant_id");--> statement-breakpoint
-- STEP-006: feature flags are tenant/venue scoped; vif_app is the RLS-enforced API role.
GRANT SELECT, INSERT, UPDATE, DELETE ON "feature_flag" TO vif_app;--> statement-breakpoint
ALTER TABLE "feature_flag" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "feature_flag" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "feature_flag_tenant_isolation" ON "feature_flag"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));