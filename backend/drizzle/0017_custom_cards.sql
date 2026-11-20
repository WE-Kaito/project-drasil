CREATE TABLE "custom_cards" (
	"id" serial PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"card" jsonb NOT NULL,
	"art" jsonb NOT NULL,
	"art_url" text,
	"image" "bytea" NOT NULL,
	"image_mime" text NOT NULL,
	"approved" boolean DEFAULT false NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "custom_cards" ADD CONSTRAINT "custom_cards_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_cards" ADD CONSTRAINT "custom_cards_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "custom_cards_owner_id_idx" ON "custom_cards" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "custom_cards_approved_idx" ON "custom_cards" USING btree ("approved","created_at");