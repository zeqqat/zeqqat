CREATE TABLE "agent_event" (
	"id" uuid PRIMARY KEY NOT NULL,
	"grant_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"by_user_id" uuid,
	"detail" jsonb,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "oauth_grant" ADD COLUMN "client_app" text;--> statement-breakpoint
ALTER TABLE "oauth_grant" ADD COLUMN "client_app_version" text;--> statement-breakpoint
ALTER TABLE "oauth_grant" ADD COLUMN "protocol_version" text;--> statement-breakpoint
ALTER TABLE "oauth_grant" ADD COLUMN "last_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tools_seen" ADD COLUMN "seen_version" text;--> statement-breakpoint
ALTER TABLE "tools_seen" ADD COLUMN "seen_tools" jsonb;--> statement-breakpoint
ALTER TABLE "tools_seen" ADD COLUMN "current_version" text;--> statement-breakpoint
ALTER TABLE "tools_seen" ADD COLUMN "current_tools" jsonb;--> statement-breakpoint
ALTER TABLE "agent_event" ADD CONSTRAINT "agent_event_grant_id_oauth_grant_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."oauth_grant"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_event" ADD CONSTRAINT "agent_event_by_user_id_user_id_fk" FOREIGN KEY ("by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;