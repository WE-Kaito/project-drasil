ALTER TABLE "decks" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Backfill (ADR-074): each owner's decks numbered 0..n-1 in the previous display order (oldest first).
UPDATE "decks" SET "position" = "ranked"."rn" - 1
FROM (
  SELECT "id", row_number() OVER (PARTITION BY "owner_id" ORDER BY "created_at", "id") AS "rn"
  FROM "decks"
) AS "ranked"
WHERE "decks"."id" = "ranked"."id";
