ALTER TABLE "loop" ADD COLUMN "workspace_id" uuid;--> statement-breakpoint
ALTER TABLE "loop" ADD CONSTRAINT "loop_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Loops made before they had a workspace: the one their last lap ran in,
-- else the account's first.
UPDATE "loop" SET "workspace_id" = coalesce(
	(SELECT l."workspace_id" FROM "loop_lap" l JOIN "workspace" w ON w."id" = l."workspace_id" WHERE l."loop_id" = "loop"."id" AND w."organization_id" = "loop"."organization_id" ORDER BY l."number" DESC LIMIT 1),
	(SELECT w."id" FROM "workspace" w WHERE w."organization_id" = "loop"."organization_id" ORDER BY w."created_at" LIMIT 1)
);
