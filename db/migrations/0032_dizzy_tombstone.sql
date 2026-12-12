ALTER TABLE "user" ADD COLUMN "first_tool_call_reported_at" timestamp with time zone;--> statement-breakpoint
-- People who already made a call that worked are not new: mark them as
-- reported, so the first_tool_call event only counts calls from here on.
UPDATE "user" u SET "first_tool_call_reported_at" = c.first FROM (
  SELECT "user_id", min("created_at") AS first FROM "call_log"
  WHERE "outcome" = 'ok' AND "user_id" IS NOT NULL AND "api_endpoint_id" IS NOT NULL
  GROUP BY "user_id"
) c WHERE u."id" = c."user_id";
