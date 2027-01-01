ALTER TABLE "agent_request" ADD COLUMN "client_app" text;--> statement-breakpoint
ALTER TABLE "oauth_grant" ADD COLUMN "apps" jsonb;