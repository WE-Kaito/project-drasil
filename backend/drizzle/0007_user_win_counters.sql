ALTER TABLE "users" DROP COLUMN "wins";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "losses";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "wins_standard" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "wins_starter" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "games_played" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "use_discord_avatar" boolean DEFAULT false NOT NULL;