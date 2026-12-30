CREATE TABLE "disconnected_instance" (
	"id" uuid PRIMARY KEY NOT NULL,
	"instance_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"workspace_ids" jsonb NOT NULL,
	"alias" text NOT NULL,
	"base_url" text NOT NULL,
	"app_slug" text NOT NULL,
	"app_name" text NOT NULL,
	"app_logo" text,
	"connected_by_user_id" uuid,
	"connected_at" timestamp with time zone NOT NULL,
	"disconnected_by_user_id" uuid,
	"disconnected_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "call_log" DROP CONSTRAINT "call_log_instance_id_instance_id_fk";
--> statement-breakpoint
ALTER TABLE "disconnected_instance" ADD CONSTRAINT "disconnected_instance_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disconnected_instance" ADD CONSTRAINT "disconnected_instance_connected_by_user_id_user_id_fk" FOREIGN KEY ("connected_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disconnected_instance" ADD CONSTRAINT "disconnected_instance_disconnected_by_user_id_user_id_fk" FOREIGN KEY ("disconnected_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "disconnected_instance_org_idx" ON "disconnected_instance" USING btree ("organization_id","disconnected_at");--> statement-breakpoint
CREATE INDEX "disconnected_instance_instance_idx" ON "disconnected_instance" USING btree ("instance_id");