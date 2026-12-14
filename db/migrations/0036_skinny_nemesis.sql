CREATE TABLE "cli_device" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"token_hint" text NOT NULL,
	"cli_version" text,
	"platform" text,
	"last_seen_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cli_device_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "cli_login" (
	"id" uuid PRIMARY KEY NOT NULL,
	"device_code_hash" text NOT NULL,
	"user_code" text NOT NULL,
	"device_name" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"user_id" uuid,
	"workspace_id" uuid,
	"device_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cli_login_device_code_hash_unique" UNIQUE("device_code_hash"),
	CONSTRAINT "cli_login_user_code_unique" UNIQUE("user_code")
);
--> statement-breakpoint
CREATE TABLE "relay_call" (
	"id" uuid PRIMARY KEY NOT NULL,
	"device_id" uuid NOT NULL,
	"server" text NOT NULL,
	"tool" text NOT NULL,
	"arguments" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "instance" ADD COLUMN "local_device_id" uuid;--> statement-breakpoint
ALTER TABLE "instance" ADD COLUMN "local_server" text;--> statement-breakpoint
ALTER TABLE "cli_device" ADD CONSTRAINT "cli_device_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cli_device" ADD CONSTRAINT "cli_device_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cli_device" ADD CONSTRAINT "cli_device_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cli_login" ADD CONSTRAINT "cli_login_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cli_login" ADD CONSTRAINT "cli_login_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cli_login" ADD CONSTRAINT "cli_login_device_id_cli_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."cli_device"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relay_call" ADD CONSTRAINT "relay_call_device_id_cli_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."cli_device"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "relay_call_device_status_idx" ON "relay_call" USING btree ("device_id","status");--> statement-breakpoint
ALTER TABLE "instance" ADD CONSTRAINT "instance_local_device_id_cli_device_id_fk" FOREIGN KEY ("local_device_id") REFERENCES "public"."cli_device"("id") ON DELETE set null ON UPDATE no action;