CREATE TABLE "loop_auto_lap" (
	"lap_id" uuid PRIMARY KEY NOT NULL,
	"loop_id" uuid NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"missed" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'working' NOT NULL,
	"step" integer DEFAULT 0 NOT NULL,
	"told" integer DEFAULT -1 NOT NULL,
	"messages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ask" jsonb,
	"leave" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"approved" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sending" text,
	"pay_with" text NOT NULL,
	"instance_id" uuid,
	"model" text,
	"model_info" jsonb,
	"limit_micros" bigint NOT NULL,
	"spent_micros" bigint DEFAULT 0 NOT NULL,
	"pending_micros" bigint DEFAULT 0 NOT NULL,
	"charged_micros" bigint DEFAULT 0 NOT NULL,
	"work_id" uuid,
	"turns" integer DEFAULT 0 NOT NULL,
	"nudges" integer DEFAULT 0 NOT NULL,
	"lock_id" uuid,
	"locked_until" timestamp with time zone,
	"next_check_at" timestamp with time zone DEFAULT now() NOT NULL,
	"active_since" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "loop_auto_lap_status_check" CHECK ("loop_auto_lap"."status" in ('working','waiting','handed','over'))
);
--> statement-breakpoint
CREATE TABLE "loop_schedule" (
	"loop_id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"every" jsonb NOT NULL,
	"time_zone" text NOT NULL,
	"pay_with" text NOT NULL,
	"instance_id" uuid,
	"model" text,
	"model_info" jsonb,
	"leave" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"lap_limit_micros" bigint NOT NULL,
	"month_limit_micros" bigint NOT NULL,
	"next_at" timestamp with time zone NOT NULL,
	"due_at" timestamp with time zone,
	"problem" text,
	"problem_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loop_schedule_pay_check" CHECK ("loop_schedule"."pay_with" in ('none','key','credits'))
);
--> statement-breakpoint
ALTER TABLE "loop_auto_lap" ADD CONSTRAINT "loop_auto_lap_lap_id_loop_lap_id_fk" FOREIGN KEY ("lap_id") REFERENCES "public"."loop_lap"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop_auto_lap" ADD CONSTRAINT "loop_auto_lap_loop_id_loop_id_fk" FOREIGN KEY ("loop_id") REFERENCES "public"."loop"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop_schedule" ADD CONSTRAINT "loop_schedule_loop_id_loop_id_fk" FOREIGN KEY ("loop_id") REFERENCES "public"."loop"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop_schedule" ADD CONSTRAINT "loop_schedule_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop_schedule" ADD CONSTRAINT "loop_schedule_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop_schedule" ADD CONSTRAINT "loop_schedule_connection_id_connection_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."connection"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loop_schedule" ADD CONSTRAINT "loop_schedule_instance_id_instance_id_fk" FOREIGN KEY ("instance_id") REFERENCES "public"."instance"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "loop_auto_lap_loop_idx" ON "loop_auto_lap" USING btree ("loop_id","created_at");--> statement-breakpoint
CREATE INDEX "loop_auto_lap_due_idx" ON "loop_auto_lap" USING btree ("next_check_at") WHERE "loop_auto_lap"."status" = 'working';--> statement-breakpoint
CREATE INDEX "loop_schedule_due_idx" ON "loop_schedule" USING btree ("next_at") WHERE "loop_schedule"."active";