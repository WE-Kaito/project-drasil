ALTER TABLE "users" ALTER COLUMN "avatar_id" SET DEFAULT 'pteromon';--> statement-breakpoint
UPDATE "users" SET "avatar_id" = 'pteromon' WHERE "avatar_id" IS NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "avatar_id" SET NOT NULL;
