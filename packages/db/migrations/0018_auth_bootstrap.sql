-- STEP-043: username-first bootstrap and optional email identity.
-- Existing accounts and invites keep their email; username becomes an optional
-- globally unique login identifier and email is nullable.
ALTER TABLE "app_user" ADD COLUMN "username" text;--> statement-breakpoint
ALTER TABLE "app_user" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "invite" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "invite" ADD COLUMN "username" text;--> statement-breakpoint
CREATE UNIQUE INDEX "app_user_username_key" ON "app_user" USING btree ("username");--> statement-breakpoint
CREATE INDEX "invite_tenant_username_idx" ON "invite" USING btree ("tenant_id","username");--> statement-breakpoint
ALTER TABLE "app_user" ADD CONSTRAINT "app_user_identity_present" CHECK ("email" IS NOT NULL OR "username" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "app_user" ADD CONSTRAINT "app_user_username_format" CHECK ("username" IS NULL OR "username" ~ '^[a-z0-9][a-z0-9._-]{2,31}$');--> statement-breakpoint
ALTER TABLE "invite" ADD CONSTRAINT "invite_identity_present" CHECK ("email" IS NOT NULL OR "username" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "invite" ADD CONSTRAINT "invite_username_format" CHECK ("username" IS NULL OR "username" ~ '^[a-z0-9][a-z0-9._-]{2,31}$');
