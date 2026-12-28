CREATE TABLE "ingredient" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"key" text NOT NULL,
	"name_fr" text NOT NULL,
	"name_en" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "item_86_propagation" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"batch_id" text NOT NULL,
	"channel" text NOT NULL,
	"action" text DEFAULT 'mark' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"external_ref" text,
	"acknowledged_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_86_propagation_channel_valid" CHECK (channel in ('kitchen', 'ordering', 'qr', 'pos', 'delivery')),
	CONSTRAINT "item_86_propagation_action_valid" CHECK (action in ('mark', 'restore')),
	CONSTRAINT "item_86_propagation_status_valid" CHECK (status in ('pending', 'done', 'failed')),
	CONSTRAINT "item_86_propagation_attempts_non_negative" CHECK (attempts >= 0)
);
--> statement-breakpoint
CREATE TABLE "menu_item_ingredient" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"menu_item_id" text NOT NULL,
	"ingredient_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "item_86" ADD COLUMN "batch_id" text;--> statement-breakpoint
ALTER TABLE "item_86" ADD COLUMN "scope" text DEFAULT 'item' NOT NULL;--> statement-breakpoint
ALTER TABLE "item_86" ADD COLUMN "ingredient_key" text;--> statement-breakpoint
ALTER TABLE "item_86" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "item_86" ADD COLUMN "source" text DEFAULT 'cloud' NOT NULL;--> statement-breakpoint
ALTER TABLE "item_86" ADD COLUMN "restore_note" text;--> statement-breakpoint
ALTER TABLE "item_86" ADD COLUMN "restored_by" text;--> statement-breakpoint
ALTER TABLE "ingredient" ADD CONSTRAINT "ingredient_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ingredient" ADD CONSTRAINT "ingredient_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_86_propagation" ADD CONSTRAINT "item_86_propagation_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_86_propagation" ADD CONSTRAINT "item_86_propagation_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_item_ingredient" ADD CONSTRAINT "menu_item_ingredient_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_item_ingredient" ADD CONSTRAINT "menu_item_ingredient_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_item_ingredient" ADD CONSTRAINT "menu_item_ingredient_menu_item_id_menu_item_id_fk" FOREIGN KEY ("menu_item_id") REFERENCES "public"."menu_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_item_ingredient" ADD CONSTRAINT "menu_item_ingredient_ingredient_id_ingredient_id_fk" FOREIGN KEY ("ingredient_id") REFERENCES "public"."ingredient"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ingredient_venue_key_idx" ON "ingredient" USING btree ("venue_id","key");--> statement-breakpoint
CREATE INDEX "ingredient_tenant_id_idx" ON "ingredient" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "item_86_propagation_batch_action_channel_idx" ON "item_86_propagation" USING btree ("batch_id","action","channel");--> statement-breakpoint
CREATE INDEX "item_86_propagation_venue_status_idx" ON "item_86_propagation" USING btree ("venue_id","status");--> statement-breakpoint
CREATE INDEX "item_86_propagation_tenant_id_idx" ON "item_86_propagation" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "menu_item_ingredient_unique_idx" ON "menu_item_ingredient" USING btree ("menu_item_id","ingredient_id");--> statement-breakpoint
CREATE INDEX "menu_item_ingredient_ingredient_id_idx" ON "menu_item_ingredient" USING btree ("ingredient_id");--> statement-breakpoint
CREATE INDEX "menu_item_ingredient_tenant_id_idx" ON "menu_item_ingredient" USING btree ("tenant_id");--> statement-breakpoint
ALTER TABLE "item_86" ADD CONSTRAINT "item_86_restored_by_app_user_id_fk" FOREIGN KEY ("restored_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "item_86_batch_id_idx" ON "item_86" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "item_86_venue_active_idx" ON "item_86" USING btree ("venue_id","ended_at");--> statement-breakpoint
ALTER TABLE "item_86" ADD CONSTRAINT "item_86_scope_valid" CHECK (scope in ('item', 'ingredient'));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "ingredient" TO vif_app;--> statement-breakpoint
ALTER TABLE "ingredient" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ingredient" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "ingredient_tenant_isolation" ON "ingredient"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "item_86_propagation" TO vif_app;--> statement-breakpoint
ALTER TABLE "item_86_propagation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "item_86_propagation" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "item_86_propagation_tenant_isolation" ON "item_86_propagation"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "menu_item_ingredient" TO vif_app;--> statement-breakpoint
ALTER TABLE "menu_item_ingredient" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "menu_item_ingredient" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "menu_item_ingredient_tenant_isolation" ON "menu_item_ingredient"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));