ALTER TABLE "telemetry_install" ADD COLUMN "status" text DEFAULT 'ready' NOT NULL;--> statement-breakpoint
ALTER TABLE "telemetry_install" ADD COLUMN "failed_step" text;--> statement-breakpoint
ALTER TABLE "telemetry_install" ADD COLUMN "last_failed_at" timestamp with time zone;