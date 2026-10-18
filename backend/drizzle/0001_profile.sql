ALTER TABLE "users" RENAME COLUMN "avatar" TO "discord_avatar";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "avatar_id" text;