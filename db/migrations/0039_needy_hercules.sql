CREATE TABLE "agent_registration" (
	"id" uuid PRIMARY KEY NOT NULL,
	"claim_token_hash" text NOT NULL,
	"attempt_token_hash" text NOT NULL,
	"user_code_hash" text NOT NULL,
	"email" text NOT NULL,
	"client_name" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"code_expires_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"last_polled_at" timestamp with time zone,
	"user_id" uuid,
	"connection_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_registration_claim_token_hash_unique" UNIQUE("claim_token_hash"),
	CONSTRAINT "agent_registration_attempt_token_hash_unique" UNIQUE("attempt_token_hash"),
	CONSTRAINT "agent_registration_status_check" CHECK ("agent_registration"."status" in ('pending','approved','denied','claimed'))
);
--> statement-breakpoint
ALTER TABLE "oauth_token" DROP CONSTRAINT "oauth_token_kind_check";--> statement-breakpoint
ALTER TABLE "agent_registration" ADD CONSTRAINT "agent_registration_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_registration" ADD CONSTRAINT "agent_registration_connection_id_connection_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."connection"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_registration_expires_idx" ON "agent_registration" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "oauth_token" ADD CONSTRAINT "oauth_token_kind_check" CHECK ("oauth_token"."kind" in ('access','refresh','agent','assertion'));