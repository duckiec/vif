CREATE TABLE "category" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"menu_id" text NOT NULL,
	"name" text NOT NULL,
	"name_en" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "check" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"order_id" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"subtotal_cents" integer DEFAULT 0 NOT NULL,
	"discount_cents" integer DEFAULT 0 NOT NULL,
	"gst_cents" integer DEFAULT 0 NOT NULL,
	"qst_cents" integer DEFAULT 0 NOT NULL,
	"tax_cents" integer DEFAULT 0 NOT NULL,
	"service_charge_cents" integer DEFAULT 0 NOT NULL,
	"tip_cents" integer DEFAULT 0 NOT NULL,
	"total_cents" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "check_total_formula" CHECK (total_cents = subtotal_cents - discount_cents + tax_cents + service_charge_cents),
	CONSTRAINT "check_tax_split" CHECK (tax_cents = gst_cents + qst_cents),
	CONSTRAINT "check_amounts_non_negative" CHECK (subtotal_cents >= 0 AND discount_cents >= 0 AND gst_cents >= 0 AND qst_cents >= 0 AND tax_cents >= 0 AND service_charge_cents >= 0 AND tip_cents >= 0 AND total_cents >= 0)
);
--> statement-breakpoint
CREATE TABLE "check_split" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"check_id" text NOT NULL,
	"seat" integer,
	"amount_cents" integer NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "check_split_amount_non_negative" CHECK (amount_cents >= 0)
);
--> statement-breakpoint
CREATE TABLE "discount" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"check_id" text NOT NULL,
	"type" text DEFAULT 'discount' NOT NULL,
	"amount_cents" integer NOT NULL,
	"reason" text NOT NULL,
	"approved_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discount_amount_non_negative" CHECK (amount_cents >= 0)
);
--> statement-breakpoint
CREATE TABLE "external_order" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"provider" text NOT NULL,
	"external_id" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'received' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fiscal_document" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"provider" text NOT NULL,
	"document_type" text DEFAULT 'invoice' NOT NULL,
	"external_id" text NOT NULL,
	"original_document_id" text,
	"payload_hash" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fiscal_document_amount_non_negative" CHECK (amount_cents >= 0)
);
--> statement-breakpoint
CREATE TABLE "floor" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"name" text NOT NULL,
	"width" integer DEFAULT 1200 NOT NULL,
	"height" integer DEFAULT 800 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'published' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "floor_dimensions_positive" CHECK (width > 0 AND height > 0)
);
--> statement-breakpoint
CREATE TABLE "guest" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"email" text,
	"locale" text DEFAULT 'fr-CA' NOT NULL,
	"vip" boolean DEFAULT false NOT NULL,
	"no_show_count" integer DEFAULT 0 NOT NULL,
	"visits" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "guest_allergy" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"guest_id" text NOT NULL,
	"allergen" text NOT NULL,
	"severity" text DEFAULT 'moderate' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guest_consent" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"guest_id" text NOT NULL,
	"channel" text NOT NULL,
	"purpose" text DEFAULT 'marketing' NOT NULL,
	"granted" boolean NOT NULL,
	"source" text DEFAULT 'seed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guest_tag" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"guest_id" text NOT NULL,
	"tag" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "integration_connection" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"provider" text NOT NULL,
	"status" text DEFAULT 'disconnected' NOT NULL,
	"credentials_ref" text,
	"last_sync_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "item_86" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"menu_item_id" text NOT NULL,
	"reason" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"actor_id" text
);
--> statement-breakpoint
CREATE TABLE "kds_ticket" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"order_id" text NOT NULL,
	"station" text NOT NULL,
	"course" text NOT NULL,
	"status" text DEFAULT 'fired' NOT NULL,
	"fired_at" timestamp with time zone DEFAULT now() NOT NULL,
	"bumped_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "kds_ticket_item" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"ticket_id" text NOT NULL,
	"order_item_id" text NOT NULL,
	"status" text DEFAULT 'fired' NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "legal_entity" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"name" text NOT NULL,
	"gst_number" text,
	"qst_number" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "menu" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"name" text NOT NULL,
	"locale" text DEFAULT 'fr-CA' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "menu_item" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"category_id" text NOT NULL,
	"name_fr" text NOT NULL,
	"name_en" text NOT NULL,
	"description_fr" text DEFAULT '' NOT NULL,
	"description_en" text DEFAULT '' NOT NULL,
	"price_cents" integer NOT NULL,
	"cost_cents" integer DEFAULT 0 NOT NULL,
	"tax_class" text DEFAULT 'prepared_food' NOT NULL,
	"allergens" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"dietary" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"available" boolean DEFAULT true NOT NULL,
	"station_id" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "menu_item_price_cents_non_negative" CHECK (price_cents >= 0 AND cost_cents >= 0)
);
--> statement-breakpoint
CREATE TABLE "modifier_group" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"menu_item_id" text NOT NULL,
	"name_fr" text NOT NULL,
	"name_en" text NOT NULL,
	"min" integer DEFAULT 0 NOT NULL,
	"max" integer,
	"required" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "modifier_group_min_non_negative" CHECK ("min" >= 0)
);
--> statement-breakpoint
CREATE TABLE "modifier_option" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"group_id" text NOT NULL,
	"name_fr" text NOT NULL,
	"name_en" text NOT NULL,
	"price_delta_cents" integer DEFAULT 0 NOT NULL,
	"allergens" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text,
	"guest_id" text,
	"channel" text NOT NULL,
	"template" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"provider_ref" text,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"table_session_id" text NOT NULL,
	"server_id" text,
	"status" text DEFAULT 'open' NOT NULL,
	"channel" text DEFAULT 'dine_in' NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "order_item" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"order_id" text NOT NULL,
	"menu_item_id" text NOT NULL,
	"seat" integer,
	"course" text DEFAULT 'main' NOT NULL,
	"qty" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'sent' NOT NULL,
	"notes" text,
	"price_cents" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_item_qty_positive" CHECK (qty > 0),
	CONSTRAINT "order_item_price_cents_non_negative" CHECK (price_cents >= 0)
);
--> statement-breakpoint
CREATE TABLE "order_item_modifier" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"order_item_id" text NOT NULL,
	"modifier_option_id" text NOT NULL,
	"price_delta_cents" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"check_id" text NOT NULL,
	"provider" text NOT NULL,
	"provider_ref" text,
	"amount_cents" integer NOT NULL,
	"tip_cents" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'approved' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_amounts_non_negative" CHECK (amount_cents >= 0 AND tip_cents >= 0)
);
--> statement-breakpoint
CREATE TABLE "reservation" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"guest_id" text,
	"party_size" integer NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"duration_min" integer DEFAULT 105 NOT NULL,
	"status" text DEFAULT 'confirmed' NOT NULL,
	"source" text DEFAULT 'phone' NOT NULL,
	"table_id" text,
	"notes" text,
	"seated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reservation_party_size_positive" CHECK (party_size > 0)
);
--> statement-breakpoint
CREATE TABLE "section" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"floor_id" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"color" text DEFAULT 'stone' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "section_assignment" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"shift_id" text NOT NULL,
	"section_id" text NOT NULL,
	"user_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shift" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"name" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "station" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"name" text NOT NULL,
	"printer_id" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_conflict" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"entity" text NOT NULL,
	"local_value" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"remote_value" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"resolution" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_outbox" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"aggregate_type" text NOT NULL,
	"aggregate_id" text NOT NULL,
	"event_type" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"payload_hash" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "table" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"floor_id" text NOT NULL,
	"section_id" text NOT NULL,
	"label" text NOT NULL,
	"seats" integer NOT NULL,
	"shape" text DEFAULT 'square' NOT NULL,
	"x" integer DEFAULT 0 NOT NULL,
	"y" integer DEFAULT 0 NOT NULL,
	"w" integer DEFAULT 96 NOT NULL,
	"h" integer DEFAULT 72 NOT NULL,
	"rotation" integer DEFAULT 0 NOT NULL,
	"joinable" boolean DEFAULT false NOT NULL,
	"accessible" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'available' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "table_seats_positive" CHECK (seats > 0),
	CONSTRAINT "table_dimensions_positive" CHECK (w > 0 AND h > 0)
);
--> statement-breakpoint
CREATE TABLE "table_join" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"table_a_id" text NOT NULL,
	"table_b_id" text NOT NULL,
	"direction" text DEFAULT 'horizontal' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "table_session" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"table_id" text NOT NULL,
	"guest_id" text,
	"covers" integer DEFAULT 1 NOT NULL,
	"server_id" text,
	"status" text DEFAULT 'open' NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "table_session_covers_positive" CHECK (covers > 0)
);
--> statement-breakpoint
CREATE TABLE "table_state_event" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"table_id" text NOT NULL,
	"session_id" text,
	"from_state" text NOT NULL,
	"to_state" text NOT NULL,
	"actor_id" text,
	"reason" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "void_log" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"order_item_id" text NOT NULL,
	"reason" text NOT NULL,
	"actor_id" text,
	"approved_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "waitlist_entry" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"guest_id" text,
	"party_size" integer NOT NULL,
	"quoted_min" integer NOT NULL,
	"quoted_max" integer NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"seated_at" timestamp with time zone,
	CONSTRAINT "waitlist_entry_party_size_positive" CHECK (party_size > 0),
	CONSTRAINT "waitlist_entry_quote_range" CHECK (quoted_min > 0 AND quoted_max >= quoted_min)
);
--> statement-breakpoint
ALTER TABLE "category" ADD CONSTRAINT "category_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category" ADD CONSTRAINT "category_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category" ADD CONSTRAINT "category_menu_id_menu_id_fk" FOREIGN KEY ("menu_id") REFERENCES "public"."menu"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check" ADD CONSTRAINT "check_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check" ADD CONSTRAINT "check_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check" ADD CONSTRAINT "check_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_split" ADD CONSTRAINT "check_split_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_split" ADD CONSTRAINT "check_split_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_split" ADD CONSTRAINT "check_split_check_id_check_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."check"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discount" ADD CONSTRAINT "discount_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discount" ADD CONSTRAINT "discount_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discount" ADD CONSTRAINT "discount_check_id_check_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."check"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discount" ADD CONSTRAINT "discount_approved_by_app_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_order" ADD CONSTRAINT "external_order_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_order" ADD CONSTRAINT "external_order_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fiscal_document" ADD CONSTRAINT "fiscal_document_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fiscal_document" ADD CONSTRAINT "fiscal_document_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fiscal_document" ADD CONSTRAINT "fiscal_document_original_document_id_fiscal_document_id_fk" FOREIGN KEY ("original_document_id") REFERENCES "public"."fiscal_document"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "floor" ADD CONSTRAINT "floor_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "floor" ADD CONSTRAINT "floor_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest" ADD CONSTRAINT "guest_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_allergy" ADD CONSTRAINT "guest_allergy_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_allergy" ADD CONSTRAINT "guest_allergy_guest_id_guest_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."guest"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_consent" ADD CONSTRAINT "guest_consent_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_consent" ADD CONSTRAINT "guest_consent_guest_id_guest_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."guest"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_tag" ADD CONSTRAINT "guest_tag_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_tag" ADD CONSTRAINT "guest_tag_guest_id_guest_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."guest"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_connection" ADD CONSTRAINT "integration_connection_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integration_connection" ADD CONSTRAINT "integration_connection_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_86" ADD CONSTRAINT "item_86_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_86" ADD CONSTRAINT "item_86_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_86" ADD CONSTRAINT "item_86_menu_item_id_menu_item_id_fk" FOREIGN KEY ("menu_item_id") REFERENCES "public"."menu_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_86" ADD CONSTRAINT "item_86_actor_id_app_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kds_ticket" ADD CONSTRAINT "kds_ticket_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kds_ticket" ADD CONSTRAINT "kds_ticket_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kds_ticket" ADD CONSTRAINT "kds_ticket_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kds_ticket_item" ADD CONSTRAINT "kds_ticket_item_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kds_ticket_item" ADD CONSTRAINT "kds_ticket_item_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kds_ticket_item" ADD CONSTRAINT "kds_ticket_item_ticket_id_kds_ticket_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."kds_ticket"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kds_ticket_item" ADD CONSTRAINT "kds_ticket_item_order_item_id_order_item_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_entity" ADD CONSTRAINT "legal_entity_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu" ADD CONSTRAINT "menu_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu" ADD CONSTRAINT "menu_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_item" ADD CONSTRAINT "menu_item_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_item" ADD CONSTRAINT "menu_item_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_item" ADD CONSTRAINT "menu_item_category_id_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."category"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_item" ADD CONSTRAINT "menu_item_station_id_station_id_fk" FOREIGN KEY ("station_id") REFERENCES "public"."station"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modifier_group" ADD CONSTRAINT "modifier_group_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modifier_group" ADD CONSTRAINT "modifier_group_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modifier_group" ADD CONSTRAINT "modifier_group_menu_item_id_menu_item_id_fk" FOREIGN KEY ("menu_item_id") REFERENCES "public"."menu_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modifier_option" ADD CONSTRAINT "modifier_option_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modifier_option" ADD CONSTRAINT "modifier_option_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modifier_option" ADD CONSTRAINT "modifier_option_group_id_modifier_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."modifier_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_guest_id_guest_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."guest"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_table_session_id_table_session_id_fk" FOREIGN KEY ("table_session_id") REFERENCES "public"."table_session"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_server_id_app_user_id_fk" FOREIGN KEY ("server_id") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item" ADD CONSTRAINT "order_item_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item" ADD CONSTRAINT "order_item_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item" ADD CONSTRAINT "order_item_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item" ADD CONSTRAINT "order_item_menu_item_id_menu_item_id_fk" FOREIGN KEY ("menu_item_id") REFERENCES "public"."menu_item"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item_modifier" ADD CONSTRAINT "order_item_modifier_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item_modifier" ADD CONSTRAINT "order_item_modifier_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item_modifier" ADD CONSTRAINT "order_item_modifier_order_item_id_order_item_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item_modifier" ADD CONSTRAINT "order_item_modifier_modifier_option_id_modifier_option_id_fk" FOREIGN KEY ("modifier_option_id") REFERENCES "public"."modifier_option"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_check_id_check_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."check"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_guest_id_guest_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."guest"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_table_id_table_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."table"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "section" ADD CONSTRAINT "section_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "section" ADD CONSTRAINT "section_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "section" ADD CONSTRAINT "section_floor_id_floor_id_fk" FOREIGN KEY ("floor_id") REFERENCES "public"."floor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "section_assignment" ADD CONSTRAINT "section_assignment_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "section_assignment" ADD CONSTRAINT "section_assignment_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "section_assignment" ADD CONSTRAINT "section_assignment_shift_id_shift_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shift"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "section_assignment" ADD CONSTRAINT "section_assignment_section_id_section_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."section"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "section_assignment" ADD CONSTRAINT "section_assignment_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift" ADD CONSTRAINT "shift_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift" ADD CONSTRAINT "shift_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "station" ADD CONSTRAINT "station_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "station" ADD CONSTRAINT "station_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_conflict" ADD CONSTRAINT "sync_conflict_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_conflict" ADD CONSTRAINT "sync_conflict_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_outbox" ADD CONSTRAINT "sync_outbox_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_outbox" ADD CONSTRAINT "sync_outbox_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table" ADD CONSTRAINT "table_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table" ADD CONSTRAINT "table_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table" ADD CONSTRAINT "table_floor_id_floor_id_fk" FOREIGN KEY ("floor_id") REFERENCES "public"."floor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table" ADD CONSTRAINT "table_section_id_section_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."section"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_join" ADD CONSTRAINT "table_join_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_join" ADD CONSTRAINT "table_join_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_join" ADD CONSTRAINT "table_join_table_a_id_table_id_fk" FOREIGN KEY ("table_a_id") REFERENCES "public"."table"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_join" ADD CONSTRAINT "table_join_table_b_id_table_id_fk" FOREIGN KEY ("table_b_id") REFERENCES "public"."table"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_session" ADD CONSTRAINT "table_session_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_session" ADD CONSTRAINT "table_session_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_session" ADD CONSTRAINT "table_session_table_id_table_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."table"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_session" ADD CONSTRAINT "table_session_guest_id_guest_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."guest"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_session" ADD CONSTRAINT "table_session_server_id_app_user_id_fk" FOREIGN KEY ("server_id") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_state_event" ADD CONSTRAINT "table_state_event_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_state_event" ADD CONSTRAINT "table_state_event_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_state_event" ADD CONSTRAINT "table_state_event_table_id_table_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."table"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_state_event" ADD CONSTRAINT "table_state_event_session_id_table_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."table_session"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_state_event" ADD CONSTRAINT "table_state_event_actor_id_app_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "void_log" ADD CONSTRAINT "void_log_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "void_log" ADD CONSTRAINT "void_log_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "void_log" ADD CONSTRAINT "void_log_order_item_id_order_item_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "void_log" ADD CONSTRAINT "void_log_actor_id_app_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "void_log" ADD CONSTRAINT "void_log_approved_by_app_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_guest_id_guest_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."guest"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "category_menu_name_idx" ON "category" USING btree ("menu_id","name");--> statement-breakpoint
CREATE INDEX "category_menu_id_idx" ON "category" USING btree ("menu_id");--> statement-breakpoint
CREATE UNIQUE INDEX "check_order_id_key" ON "check" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "check_venue_created_idx" ON "check" USING btree ("venue_id","created_at");--> statement-breakpoint
CREATE INDEX "check_tenant_status_idx" ON "check" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE INDEX "check_split_check_id_idx" ON "check_split" USING btree ("check_id");--> statement-breakpoint
CREATE INDEX "discount_check_id_idx" ON "discount" USING btree ("check_id");--> statement-breakpoint
CREATE INDEX "discount_tenant_type_idx" ON "discount" USING btree ("tenant_id","type");--> statement-breakpoint
CREATE UNIQUE INDEX "external_order_provider_external_idx" ON "external_order" USING btree ("venue_id","provider","external_id");--> statement-breakpoint
CREATE INDEX "external_order_tenant_id_idx" ON "external_order" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fiscal_document_provider_external_idx" ON "fiscal_document" USING btree ("provider","external_id");--> statement-breakpoint
CREATE INDEX "fiscal_document_venue_created_idx" ON "fiscal_document" USING btree ("venue_id","created_at");--> statement-breakpoint
CREATE INDEX "fiscal_document_tenant_id_idx" ON "fiscal_document" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "floor_venue_name_version_idx" ON "floor" USING btree ("venue_id","name","version");--> statement-breakpoint
CREATE INDEX "floor_venue_id_idx" ON "floor" USING btree ("venue_id");--> statement-breakpoint
CREATE INDEX "floor_tenant_id_idx" ON "floor" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "guest_tenant_name_idx" ON "guest" USING btree ("tenant_id","name");--> statement-breakpoint
CREATE INDEX "guest_tenant_phone_idx" ON "guest" USING btree ("tenant_id","phone");--> statement-breakpoint
CREATE INDEX "guest_tenant_email_idx" ON "guest" USING btree ("tenant_id","email");--> statement-breakpoint
CREATE INDEX "guest_tenant_vip_idx" ON "guest" USING btree ("tenant_id","vip");--> statement-breakpoint
CREATE INDEX "guest_allergy_guest_id_idx" ON "guest_allergy" USING btree ("guest_id");--> statement-breakpoint
CREATE INDEX "guest_allergy_tenant_allergen_idx" ON "guest_allergy" USING btree ("tenant_id","allergen");--> statement-breakpoint
CREATE INDEX "guest_consent_guest_id_idx" ON "guest_consent" USING btree ("guest_id");--> statement-breakpoint
CREATE INDEX "guest_consent_tenant_channel_idx" ON "guest_consent" USING btree ("tenant_id","channel","purpose");--> statement-breakpoint
CREATE UNIQUE INDEX "guest_tag_guest_tag_idx" ON "guest_tag" USING btree ("guest_id","tag");--> statement-breakpoint
CREATE INDEX "guest_tag_tenant_tag_idx" ON "guest_tag" USING btree ("tenant_id","tag");--> statement-breakpoint
CREATE UNIQUE INDEX "integration_connection_venue_provider_idx" ON "integration_connection" USING btree ("venue_id","provider");--> statement-breakpoint
CREATE INDEX "integration_connection_tenant_id_idx" ON "integration_connection" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "item_86_venue_time_idx" ON "item_86" USING btree ("venue_id","started_at");--> statement-breakpoint
CREATE INDEX "item_86_menu_item_id_idx" ON "item_86" USING btree ("menu_item_id");--> statement-breakpoint
CREATE INDEX "kds_ticket_venue_status_idx" ON "kds_ticket" USING btree ("venue_id","status","fired_at");--> statement-breakpoint
CREATE INDEX "kds_ticket_order_id_idx" ON "kds_ticket" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "kds_ticket_item_ticket_id_idx" ON "kds_ticket_item" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "kds_ticket_item_order_item_id_idx" ON "kds_ticket_item" USING btree ("order_item_id");--> statement-breakpoint
CREATE INDEX "legal_entity_tenant_id_idx" ON "legal_entity" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "menu_venue_name_version_locale_idx" ON "menu" USING btree ("venue_id","name","version","locale");--> statement-breakpoint
CREATE INDEX "menu_venue_id_idx" ON "menu" USING btree ("venue_id");--> statement-breakpoint
CREATE INDEX "menu_item_category_id_idx" ON "menu_item" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "menu_item_venue_id_idx" ON "menu_item" USING btree ("venue_id");--> statement-breakpoint
CREATE INDEX "menu_item_station_id_idx" ON "menu_item" USING btree ("station_id");--> statement-breakpoint
CREATE INDEX "menu_item_tenant_available_idx" ON "menu_item" USING btree ("tenant_id","available");--> statement-breakpoint
CREATE INDEX "modifier_group_menu_item_id_idx" ON "modifier_group" USING btree ("menu_item_id");--> statement-breakpoint
CREATE INDEX "modifier_group_tenant_id_idx" ON "modifier_group" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "modifier_option_group_id_idx" ON "modifier_option" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "modifier_option_tenant_id_idx" ON "modifier_option" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "notification_guest_id_idx" ON "notification" USING btree ("guest_id");--> statement-breakpoint
CREATE INDEX "notification_venue_id_idx" ON "notification" USING btree ("venue_id");--> statement-breakpoint
CREATE INDEX "notification_tenant_status_idx" ON "notification" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE INDEX "order_table_session_id_idx" ON "order" USING btree ("table_session_id");--> statement-breakpoint
CREATE INDEX "order_venue_opened_idx" ON "order" USING btree ("venue_id","opened_at");--> statement-breakpoint
CREATE INDEX "order_server_id_idx" ON "order" USING btree ("server_id");--> statement-breakpoint
CREATE INDEX "order_tenant_status_idx" ON "order" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE INDEX "order_item_order_id_idx" ON "order_item" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_item_menu_item_id_idx" ON "order_item" USING btree ("menu_item_id");--> statement-breakpoint
CREATE INDEX "order_item_venue_id_idx" ON "order_item" USING btree ("venue_id");--> statement-breakpoint
CREATE INDEX "order_item_modifier_item_id_idx" ON "order_item_modifier" USING btree ("order_item_id");--> statement-breakpoint
CREATE INDEX "payment_check_id_idx" ON "payment" USING btree ("check_id");--> statement-breakpoint
CREATE INDEX "payment_venue_created_idx" ON "payment" USING btree ("venue_id","created_at");--> statement-breakpoint
CREATE INDEX "reservation_venue_start_idx" ON "reservation" USING btree ("venue_id","start_at");--> statement-breakpoint
CREATE INDEX "reservation_guest_id_idx" ON "reservation" USING btree ("guest_id");--> statement-breakpoint
CREATE INDEX "reservation_table_id_idx" ON "reservation" USING btree ("table_id");--> statement-breakpoint
CREATE INDEX "reservation_tenant_status_idx" ON "reservation" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "section_floor_code_idx" ON "section" USING btree ("floor_id","code");--> statement-breakpoint
CREATE INDEX "section_floor_id_idx" ON "section" USING btree ("floor_id");--> statement-breakpoint
CREATE INDEX "section_venue_id_idx" ON "section" USING btree ("venue_id");--> statement-breakpoint
CREATE UNIQUE INDEX "section_assignment_unique_idx" ON "section_assignment" USING btree ("shift_id","section_id","user_id");--> statement-breakpoint
CREATE INDEX "section_assignment_shift_id_idx" ON "section_assignment" USING btree ("shift_id");--> statement-breakpoint
CREATE INDEX "shift_venue_start_idx" ON "shift" USING btree ("venue_id","starts_at");--> statement-breakpoint
CREATE UNIQUE INDEX "station_venue_name_idx" ON "station" USING btree ("venue_id","name");--> statement-breakpoint
CREATE INDEX "station_venue_id_idx" ON "station" USING btree ("venue_id");--> statement-breakpoint
CREATE INDEX "sync_conflict_venue_time_idx" ON "sync_conflict" USING btree ("venue_id","created_at");--> statement-breakpoint
CREATE INDEX "sync_conflict_tenant_id_idx" ON "sync_conflict" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sync_outbox_venue_idempotency_idx" ON "sync_outbox" USING btree ("venue_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "sync_outbox_venue_status_idx" ON "sync_outbox" USING btree ("venue_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "table_floor_label_idx" ON "table" USING btree ("floor_id","label");--> statement-breakpoint
CREATE INDEX "table_floor_id_idx" ON "table" USING btree ("floor_id");--> statement-breakpoint
CREATE INDEX "table_section_id_idx" ON "table" USING btree ("section_id");--> statement-breakpoint
CREATE INDEX "table_venue_id_idx" ON "table" USING btree ("venue_id");--> statement-breakpoint
CREATE INDEX "table_tenant_id_idx" ON "table" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "table_join_pair_idx" ON "table_join" USING btree ("table_a_id","table_b_id");--> statement-breakpoint
CREATE INDEX "table_join_venue_id_idx" ON "table_join" USING btree ("venue_id");--> statement-breakpoint
CREATE UNIQUE INDEX "table_session_one_open_per_table_idx" ON "table_session" USING btree ("table_id") WHERE status = 'open';--> statement-breakpoint
CREATE INDEX "table_session_table_status_idx" ON "table_session" USING btree ("table_id","status");--> statement-breakpoint
CREATE INDEX "table_session_venue_opened_idx" ON "table_session" USING btree ("venue_id","opened_at");--> statement-breakpoint
CREATE INDEX "table_session_tenant_id_idx" ON "table_session" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "table_state_event_table_time_idx" ON "table_state_event" USING btree ("table_id","occurred_at");--> statement-breakpoint
CREATE INDEX "table_state_event_session_id_idx" ON "table_state_event" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "table_state_event_tenant_id_idx" ON "table_state_event" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "void_log_order_item_id_idx" ON "void_log" USING btree ("order_item_id");--> statement-breakpoint
CREATE INDEX "void_log_venue_created_idx" ON "void_log" USING btree ("venue_id","created_at");--> statement-breakpoint
CREATE INDEX "waitlist_entry_venue_status_idx" ON "waitlist_entry" USING btree ("venue_id","status","created_at");--> statement-breakpoint
CREATE INDEX "waitlist_entry_guest_id_idx" ON "waitlist_entry" USING btree ("guest_id");
-- STEP-007 RLS policies
-- STEP-007: tenant isolation for all core domain tables. Every table has tenant_id,
-- RLS is forced for the non-owner vif_app role, and fiscal_document is append-only.
GRANT SELECT, INSERT, UPDATE, DELETE ON "category" TO vif_app;--> statement-breakpoint
ALTER TABLE "category" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "category" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "category_tenant_isolation" ON "category"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "check" TO vif_app;--> statement-breakpoint
ALTER TABLE "check" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "check" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "check_tenant_isolation" ON "check"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "check_split" TO vif_app;--> statement-breakpoint
ALTER TABLE "check_split" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "check_split" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "check_split_tenant_isolation" ON "check_split"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "discount" TO vif_app;--> statement-breakpoint
ALTER TABLE "discount" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "discount" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "discount_tenant_isolation" ON "discount"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "external_order" TO vif_app;--> statement-breakpoint
ALTER TABLE "external_order" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "external_order" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "external_order_tenant_isolation" ON "external_order"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT ON "fiscal_document" TO vif_app;--> statement-breakpoint
ALTER TABLE "fiscal_document" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fiscal_document" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "fiscal_document_tenant_isolation" ON "fiscal_document"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "floor" TO vif_app;--> statement-breakpoint
ALTER TABLE "floor" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "floor" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "floor_tenant_isolation" ON "floor"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "guest" TO vif_app;--> statement-breakpoint
ALTER TABLE "guest" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "guest" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "guest_tenant_isolation" ON "guest"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "guest_allergy" TO vif_app;--> statement-breakpoint
ALTER TABLE "guest_allergy" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "guest_allergy" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "guest_allergy_tenant_isolation" ON "guest_allergy"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "guest_consent" TO vif_app;--> statement-breakpoint
ALTER TABLE "guest_consent" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "guest_consent" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "guest_consent_tenant_isolation" ON "guest_consent"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "guest_tag" TO vif_app;--> statement-breakpoint
ALTER TABLE "guest_tag" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "guest_tag" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "guest_tag_tenant_isolation" ON "guest_tag"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "integration_connection" TO vif_app;--> statement-breakpoint
ALTER TABLE "integration_connection" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "integration_connection" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "integration_connection_tenant_isolation" ON "integration_connection"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "item_86" TO vif_app;--> statement-breakpoint
ALTER TABLE "item_86" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "item_86" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "item_86_tenant_isolation" ON "item_86"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "kds_ticket" TO vif_app;--> statement-breakpoint
ALTER TABLE "kds_ticket" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "kds_ticket" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "kds_ticket_tenant_isolation" ON "kds_ticket"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "kds_ticket_item" TO vif_app;--> statement-breakpoint
ALTER TABLE "kds_ticket_item" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "kds_ticket_item" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "kds_ticket_item_tenant_isolation" ON "kds_ticket_item"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "legal_entity" TO vif_app;--> statement-breakpoint
ALTER TABLE "legal_entity" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "legal_entity" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "legal_entity_tenant_isolation" ON "legal_entity"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "menu" TO vif_app;--> statement-breakpoint
ALTER TABLE "menu" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "menu" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "menu_tenant_isolation" ON "menu"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "menu_item" TO vif_app;--> statement-breakpoint
ALTER TABLE "menu_item" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "menu_item" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "menu_item_tenant_isolation" ON "menu_item"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "modifier_group" TO vif_app;--> statement-breakpoint
ALTER TABLE "modifier_group" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "modifier_group" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "modifier_group_tenant_isolation" ON "modifier_group"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "modifier_option" TO vif_app;--> statement-breakpoint
ALTER TABLE "modifier_option" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "modifier_option" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "modifier_option_tenant_isolation" ON "modifier_option"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "notification" TO vif_app;--> statement-breakpoint
ALTER TABLE "notification" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notification" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "notification_tenant_isolation" ON "notification"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "order" TO vif_app;--> statement-breakpoint
ALTER TABLE "order" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "order" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "order_tenant_isolation" ON "order"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "order_item" TO vif_app;--> statement-breakpoint
ALTER TABLE "order_item" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "order_item" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "order_item_tenant_isolation" ON "order_item"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "order_item_modifier" TO vif_app;--> statement-breakpoint
ALTER TABLE "order_item_modifier" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "order_item_modifier" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "order_item_modifier_tenant_isolation" ON "order_item_modifier"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "payment" TO vif_app;--> statement-breakpoint
ALTER TABLE "payment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "payment" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "payment_tenant_isolation" ON "payment"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "reservation" TO vif_app;--> statement-breakpoint
ALTER TABLE "reservation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reservation" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "reservation_tenant_isolation" ON "reservation"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "section" TO vif_app;--> statement-breakpoint
ALTER TABLE "section" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "section" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "section_tenant_isolation" ON "section"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "section_assignment" TO vif_app;--> statement-breakpoint
ALTER TABLE "section_assignment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "section_assignment" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "section_assignment_tenant_isolation" ON "section_assignment"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "shift" TO vif_app;--> statement-breakpoint
ALTER TABLE "shift" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shift" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "shift_tenant_isolation" ON "shift"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "station" TO vif_app;--> statement-breakpoint
ALTER TABLE "station" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "station" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "station_tenant_isolation" ON "station"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "sync_conflict" TO vif_app;--> statement-breakpoint
ALTER TABLE "sync_conflict" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sync_conflict" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "sync_conflict_tenant_isolation" ON "sync_conflict"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "sync_outbox" TO vif_app;--> statement-breakpoint
ALTER TABLE "sync_outbox" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sync_outbox" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "sync_outbox_tenant_isolation" ON "sync_outbox"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "table" TO vif_app;--> statement-breakpoint
ALTER TABLE "table" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "table" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "table_tenant_isolation" ON "table"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "table_join" TO vif_app;--> statement-breakpoint
ALTER TABLE "table_join" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "table_join" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "table_join_tenant_isolation" ON "table_join"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "table_session" TO vif_app;--> statement-breakpoint
ALTER TABLE "table_session" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "table_session" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "table_session_tenant_isolation" ON "table_session"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "table_state_event" TO vif_app;--> statement-breakpoint
ALTER TABLE "table_state_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "table_state_event" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "table_state_event_tenant_isolation" ON "table_state_event"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "void_log" TO vif_app;--> statement-breakpoint
ALTER TABLE "void_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "void_log" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "void_log_tenant_isolation" ON "void_log"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "waitlist_entry" TO vif_app;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "waitlist_entry" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "waitlist_entry_tenant_isolation" ON "waitlist_entry"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));--> statement-breakpoint
