CREATE TABLE "direct_messages_pending" (
	"id" text PRIMARY KEY NOT NULL,
	"from_user_id" text NOT NULL,
	"to_user_id" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "direct_messages_pending" ADD CONSTRAINT "direct_messages_pending_from_user_id_users_id_fk" FOREIGN KEY ("from_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "direct_messages_pending" ADD CONSTRAINT "direct_messages_pending_to_user_id_users_id_fk" FOREIGN KEY ("to_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "direct_messages_pending_to_idx" ON "direct_messages_pending" USING btree ("to_user_id","created_at");--> statement-breakpoint
CREATE INDEX "direct_messages_pending_from_to_idx" ON "direct_messages_pending" USING btree ("from_user_id","to_user_id");--> statement-breakpoint
CREATE INDEX "direct_messages_pending_created_at_idx" ON "direct_messages_pending" USING btree ("created_at");