CREATE TABLE "deleted_workspace" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"urls" jsonb NOT NULL,
	"deleted_by_user_id" uuid,
	"deleted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "call_log" DROP CONSTRAINT "call_log_workspace_id_workspace_id_fk";
--> statement-breakpoint
ALTER TABLE "call_log" DROP CONSTRAINT "call_log_connection_id_connection_id_fk";
--> statement-breakpoint
ALTER TABLE "loop_lap" DROP CONSTRAINT "loop_lap_workspace_id_workspace_id_fk";
--> statement-breakpoint
ALTER TABLE "deleted_workspace" ADD CONSTRAINT "deleted_workspace_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deleted_workspace" ADD CONSTRAINT "deleted_workspace_deleted_by_user_id_user_id_fk" FOREIGN KEY ("deleted_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deleted_workspace_org_idx" ON "deleted_workspace" USING btree ("organization_id","deleted_at");
