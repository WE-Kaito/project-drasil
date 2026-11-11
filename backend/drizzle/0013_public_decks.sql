CREATE TABLE "deck_votes" (
	"deck_id" text NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deck_votes_deck_id_user_id_pk" PRIMARY KEY("deck_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "decks" ADD COLUMN "is_public" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "decks" ADD COLUMN "traits" text[];--> statement-breakpoint
ALTER TABLE "decks" ADD COLUMN "vote_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "deck_votes" ADD CONSTRAINT "deck_votes_deck_id_decks_id_fk" FOREIGN KEY ("deck_id") REFERENCES "public"."decks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deck_votes" ADD CONSTRAINT "deck_votes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deck_votes_user_id_idx" ON "deck_votes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "decks_public_browse_idx" ON "decks" USING btree ("vote_count" DESC NULLS FIRST,"created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST) WHERE "decks"."is_public";
-- Backfill (ADR-082): `traits` is not computed in SQL. The traits come from the card set, so the
-- backend's `refreshDeckFormats` fills them for every deck (NULL rows included) after each card set
-- load, together with the formats; until then a NULL row matches no trait filter. `is_public`
-- defaults to false for every existing deck, `vote_count` to 0 (no votes exist yet).
