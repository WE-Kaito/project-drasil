ALTER TABLE "decks" ADD COLUMN "allowed_formats" text[];
-- Backfill (ADR-080): not in SQL. The formats need the shared ban / restriction list and the card
-- rarities, so the backend's `refreshDeckFormats` computes every deck (NULL rows included) after
-- each card set load; until then a NULL row is computed on read.
