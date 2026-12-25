CREATE TABLE "paid_balance" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"available_micros" bigint DEFAULT 0 NOT NULL,
	"held_micros" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "paid_balance_held_check" CHECK ("paid_balance"."held_micros" >= 0)
);
--> statement-breakpoint
CREATE TABLE "paid_entry" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"for_id" uuid NOT NULL,
	"amount_micros" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "paid_entry_once" UNIQUE("kind","for_id"),
	CONSTRAINT "paid_entry_kind_check" CHECK ("paid_entry"."kind" in ('topup','reversal','work'))
);
--> statement-breakpoint
CREATE TABLE "paid_topup" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"credit_micros" bigint NOT NULL,
	"pay_amount" integer NOT NULL,
	"currency" text NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paid_at" timestamp with time zone,
	CONSTRAINT "paid_topup_reference_unique" UNIQUE("reference"),
	CONSTRAINT "paid_topup_status_check" CHECK ("paid_topup"."status" in ('started','paid','reversed'))
);
--> statement-breakpoint
CREATE TABLE "paid_work" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"instance_id" uuid NOT NULL,
	"user_id" uuid,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"job_id" text,
	"status" text NOT NULL,
	"hold_micros" bigint NOT NULL,
	"cost_micros" bigint,
	"charged_micros" bigint,
	"links" jsonb,
	"links_until" timestamp with time zone,
	"error" text,
	"next_check_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "paid_work_status_check" CHECK ("paid_work"."status" in ('starting','working','done','failed'))
);
--> statement-breakpoint
CREATE INDEX "paid_entry_org_idx" ON "paid_entry" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "paid_topup_org_idx" ON "paid_topup" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "paid_work_open_idx" ON "paid_work" USING btree ("next_check_at") WHERE "paid_work"."status" in ('starting','working');--> statement-breakpoint
CREATE INDEX "paid_work_org_idx" ON "paid_work" USING btree ("organization_id","created_at");
