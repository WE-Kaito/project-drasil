ALTER TABLE "reports" DROP CONSTRAINT "reports_reason_check";--> statement-breakpoint
ALTER TABLE "reports" DROP CONSTRAINT "reports_context_check";--> statement-breakpoint
ALTER TABLE "reports" ALTER COLUMN "reporter_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_reason_check" CHECK ("reports"."reason" in ('Verbal Abuse', 'Spam', 'Inappropriate Name', 'Slow Play', 'Cheating', 'NSFW content'));--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_context_check" CHECK ("reports"."context" is null or "reports"."context" in ('chat', 'game', 'spectatorChat', 'customCardArt'));