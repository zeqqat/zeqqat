ALTER TABLE "agent_request" ADD COLUMN "chat_id" text;--> statement-breakpoint
CREATE INDEX "agent_request_chat_idx" ON "agent_request" USING btree ("chat_id");