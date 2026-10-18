CREATE TABLE "card_sync" (
	"id" text PRIMARY KEY DEFAULT 'singleton' NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	"source_hash" text NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cards" (
	"unique_card_number" text PRIMARY KEY NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
