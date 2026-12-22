ALTER TABLE "telemetry_install" ADD COLUMN "usage_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "telemetry_install" ADD COLUMN "apps" jsonb;--> statement-breakpoint
ALTER TABLE "telemetry_install" ADD COLUMN "agent" boolean;--> statement-breakpoint
ALTER TABLE "telemetry_install" ADD COLUMN "calls_7d" text;--> statement-breakpoint
ALTER TABLE "telemetry_install" ADD COLUMN "first_app_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "telemetry_install" ADD COLUMN "first_agent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "telemetry_install" ADD COLUMN "first_call_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "telemetry_install" ADD COLUMN "test" boolean DEFAULT false NOT NULL;