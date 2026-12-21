CREATE TABLE "guest_export" (
	"id" text PRIMARY KEY NOT NULL,
	"tenant_id" text NOT NULL,
	"venue_id" text NOT NULL,
	"guest_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"json_payload" jsonb NOT NULL,
	"csv_payload" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "guest" ADD COLUMN "name_normalized" text;--> statement-breakpoint
ALTER TABLE "guest" ADD COLUMN "phone_normalized" text;--> statement-breakpoint
ALTER TABLE "guest" ADD COLUMN "email_normalized" text;--> statement-breakpoint
ALTER TABLE "guest" ADD COLUMN "merged_into_id" text;--> statement-breakpoint
ALTER TABLE "guest" ADD COLUMN "anonymized_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "guest" ADD COLUMN "deletion_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "guest_export" ADD CONSTRAINT "guest_export_tenant_id_tenant_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_export" ADD CONSTRAINT "guest_export_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_export" ADD CONSTRAINT "guest_export_guest_id_guest_id_fk" FOREIGN KEY ("guest_id") REFERENCES "public"."guest"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_export" ADD CONSTRAINT "guest_export_created_by_app_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "guest_export_token_hash_key" ON "guest_export" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "guest_export_guest_id_idx" ON "guest_export" USING btree ("guest_id");--> statement-breakpoint
CREATE INDEX "guest_export_tenant_id_idx" ON "guest_export" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "guest_export_expires_at_idx" ON "guest_export" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "guest" ADD CONSTRAINT "guest_merged_into_id_guest_id_fk" FOREIGN KEY ("merged_into_id") REFERENCES "public"."guest"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "guest_tenant_name_normalized_idx" ON "guest" USING btree ("tenant_id","name_normalized");--> statement-breakpoint
CREATE INDEX "guest_tenant_phone_normalized_idx" ON "guest" USING btree ("tenant_id","phone_normalized");--> statement-breakpoint
CREATE INDEX "guest_tenant_email_normalized_idx" ON "guest" USING btree ("tenant_id","email_normalized");--> statement-breakpoint
CREATE UNIQUE INDEX "guest_tenant_phone_normalized_unique_idx" ON "guest" USING btree ("tenant_id","phone_normalized") WHERE phone_normalized IS NOT NULL AND deleted_at IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "guest_tenant_email_normalized_unique_idx" ON "guest" USING btree ("tenant_id","email_normalized") WHERE email_normalized IS NOT NULL AND deleted_at IS NULL;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION vif_normalize_guest_name(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT btrim(
    regexp_replace(
      translate(
        lower(replace(replace(coalesce(value, ''), 'œ', 'oe'), 'æ', 'ae')),
        'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ',
        'aaaaaaceeeeiiiinooooouuuuyy'
      ),
      '[[:space:]]+',
      ' ',
      'g'
    )
  );
$$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION vif_normalize_guest_phone(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN value IS NULL THEN NULL
    WHEN length(regexp_replace(value, '[^0-9]', '', 'g')) = 10
      THEN '+1' || regexp_replace(value, '[^0-9]', '', 'g')
    WHEN length(regexp_replace(value, '[^0-9]', '', 'g')) = 11
      AND left(regexp_replace(value, '[^0-9]', '', 'g'), 1) = '1'
      THEN '+' || regexp_replace(value, '[^0-9]', '', 'g')
    WHEN length(regexp_replace(value, '[^0-9]', '', 'g')) BETWEEN 8 AND 15
      THEN '+' || regexp_replace(value, '[^0-9]', '', 'g')
    ELSE NULL
  END;
$$;--> statement-breakpoint
UPDATE "guest"
SET "name_normalized" = vif_normalize_guest_name("name"),
    "phone_normalized" = vif_normalize_guest_phone("phone"),
    "email_normalized" = nullif(lower(btrim(coalesce("email", ''))), '');--> statement-breakpoint
CREATE OR REPLACE FUNCTION vif_guest_normalize_columns()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW."name_normalized" := vif_normalize_guest_name(NEW."name");
  NEW."phone_normalized" := vif_normalize_guest_phone(NEW."phone");
  NEW."email_normalized" := nullif(lower(btrim(coalesce(NEW."email", ''))), '');
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "guest_normalize_columns_trigger"
BEFORE INSERT OR UPDATE OF "name", "phone", "email" ON "guest"
FOR EACH ROW
EXECUTE FUNCTION vif_guest_normalize_columns();--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "guest_export" TO vif_app;--> statement-breakpoint
ALTER TABLE "guest_export" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "guest_export" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "guest_export_tenant_isolation" ON "guest_export"
	FOR ALL
	USING ("tenant_id" = current_setting('app.tenant_id', true))
	WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true));