CREATE TABLE "share_links" (
	"id" uuid PRIMARY KEY,
	"call_id" uuid NOT NULL,
	"created_by" text NOT NULL,
	"token_hash" text NOT NULL UNIQUE,
	"include_video" boolean DEFAULT false NOT NULL,
	"include_audio" boolean DEFAULT true NOT NULL,
	"include_transcript" boolean DEFAULT true NOT NULL,
	"allow_download" boolean DEFAULT false NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "share_links_call_idx" ON "share_links" ("call_id");--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_call_id_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "calls"("id");--> statement-breakpoint
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_created_by_users_id_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id");