CREATE TABLE "loop" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"kind" text NOT NULL,
	"visibility" text DEFAULT 'private' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"paused_reason" text,
	"definition" jsonb NOT NULL,
	"apps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"lap_count" integer DEFAULT 0 NOT NULL,
	"last_lap_at" timestamp with time zone,
	"copy_count" integer DEFAULT 0 NOT NULL,
	"copied_from_loop_id" uuid,
	"copied_from_name" text,
	"copied_from_version" integer,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loop_org_slug_unique" UNIQUE("organization_id","slug"),
	CONSTRAINT "loop_slug_check" CHECK ("loop"."slug" ~ '^[a-z0-9]+(_[a-z0-9]+)*$'),
	CONSTRAINT "loop_kind_check" CHECK ("loop"."kind" in ('growth','goal','guard')),
	CONSTRAINT "loop_visibility_check" CHECK ("loop"."visibility" in ('public','private')),
	CONSTRAINT "loop_status_check" CHECK ("loop"."status" in ('active','paused','done'))
);
--> statement-breakpoint
CREATE TABLE "loop_lap" (
	"id" uuid PRIMARY KEY NOT NULL,
	"loop_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"version" integer NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"workspace_id" uuid,
	"connection_id" uuid,
	"user_id" uuid,
	"oauth_client_id" uuid,
	"agent" text,
	"model" text,
	"steps" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"kpi_value" text,
	"kpi_source" text,
	"kpi_note" text,
	"summary" text,
	"human_check" jsonb,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "loop_lap_loop_number_unique" UNIQUE("loop_id","number"),
	CONSTRAINT "loop_lap_status_check" CHECK ("loop_lap"."status" in ('running','done','failed','stopped','abandoned'))
);
--> statement-breakpoint
CREATE TABLE "loop_lesson" (
	"id" uuid PRIMARY KEY NOT NULL,
	"loop_id" uuid NOT NULL,
	"lap_id" uuid,
	"lap_number" integer,
	"title" text NOT NULL,
	"note" text NOT NULL,
	"model" text,
	"agent" text,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "loop_version" (
	"id" uuid PRIMARY KEY NOT NULL,
	"loop_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"kind" text NOT NULL,
	"definition" jsonb NOT NULL,
	"what_changed" text NOT NULL,
	"why" text DEFAULT '' NOT NULL,
	"made_by_user_id" uuid,
	"made_by_model" text,
	"after_lap" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loop_version_loop_version_unique" UNIQUE("loop_id","version")
);
--> statement-breakpoint
ALTER TABLE "call_log" ADD COLUMN "loop_lap_id" uuid;--> statement-breakpoint
ALTER TABLE "loop" ADD CONSTRAINT "loop_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop" ADD CONSTRAINT "loop_copied_from_loop_id_loop_id_fk" FOREIGN KEY ("copied_from_loop_id") REFERENCES "public"."loop"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop" ADD CONSTRAINT "loop_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop_lap" ADD CONSTRAINT "loop_lap_loop_id_loop_id_fk" FOREIGN KEY ("loop_id") REFERENCES "public"."loop"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop_lap" ADD CONSTRAINT "loop_lap_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop_lap" ADD CONSTRAINT "loop_lap_connection_id_connection_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."connection"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop_lap" ADD CONSTRAINT "loop_lap_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop_lap" ADD CONSTRAINT "loop_lap_oauth_client_id_oauth_client_id_fk" FOREIGN KEY ("oauth_client_id") REFERENCES "public"."oauth_client"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop_lesson" ADD CONSTRAINT "loop_lesson_loop_id_loop_id_fk" FOREIGN KEY ("loop_id") REFERENCES "public"."loop"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop_lesson" ADD CONSTRAINT "loop_lesson_lap_id_loop_lap_id_fk" FOREIGN KEY ("lap_id") REFERENCES "public"."loop_lap"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop_version" ADD CONSTRAINT "loop_version_loop_id_loop_id_fk" FOREIGN KEY ("loop_id") REFERENCES "public"."loop"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop_version" ADD CONSTRAINT "loop_version_made_by_user_id_user_id_fk" FOREIGN KEY ("made_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "loop_lap_running_idx" ON "loop_lap" USING btree ("user_id","status");--> statement-breakpoint
ALTER TABLE "call_log" ADD CONSTRAINT "call_log_loop_lap_id_loop_lap_id_fk" FOREIGN KEY ("loop_lap_id") REFERENCES "public"."loop_lap"("id") ON DELETE set null ON UPDATE no action;