CREATE TABLE "accounts" (
	"id" text PRIMARY KEY,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_provider_account_uidx" UNIQUE("provider_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "call_events" (
	"id" uuid PRIMARY KEY,
	"call_id" uuid NOT NULL,
	"actor_participant_id" uuid,
	"type" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"trace_id" text,
	"data" jsonb
);
--> statement-breakpoint
CREATE TABLE "call_participants" (
	"id" uuid PRIMARY KEY,
	"call_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"seat" text NOT NULL,
	"display_name" text NOT NULL,
	"capture_mode" text,
	"client_info" jsonb,
	"first_joined_at" timestamp with time zone,
	"last_left_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone,
	CONSTRAINT "call_participants_call_user_uidx" UNIQUE("call_id","user_id"),
	CONSTRAINT "call_participants_call_seat_uidx" UNIQUE("call_id","seat"),
	CONSTRAINT "call_participants_seat_check" CHECK ("seat" in ('a', 'b')),
	CONSTRAINT "call_participants_capture_mode_check" CHECK ("capture_mode" is null or "capture_mode" in ('studio', 'standard'))
);
--> statement-breakpoint
CREATE TABLE "calls" (
	"id" uuid PRIMARY KEY,
	"host_user_id" text NOT NULL,
	"title" text NOT NULL,
	"kind" text NOT NULL,
	"language" text NOT NULL,
	"topic" text,
	"key_words" text[] DEFAULT '{}'::text[] NOT NULL,
	"invite_code" text NOT NULL UNIQUE,
	"invite_expires_at" timestamp with time zone NOT NULL,
	"room_name" text NOT NULL UNIQUE,
	"status" text NOT NULL,
	"recording_status" text NOT NULL,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"end_reason" text,
	"purge_after" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"purged_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calls_title_len" CHECK (char_length("title") between 1 and 120),
	CONSTRAINT "calls_kind_check" CHECK ("kind" in ('sample', 'interview')),
	CONSTRAINT "calls_language_check" CHECK ("language" in ('hi', 'hinglish', 'en')),
	CONSTRAINT "calls_topic_len" CHECK ("topic" is null or char_length("topic") <= 300),
	CONSTRAINT "calls_status_check" CHECK ("status" in ('open', 'live', 'ended', 'cancelled', 'expired')),
	CONSTRAINT "calls_recording_status_check" CHECK ("recording_status" in ('none', 'starting', 'recording', 'uploading', 'processing', 'ready', 'partial', 'failed', 'discarded')),
	CONSTRAINT "calls_end_reason_check" CHECK ("end_reason" is null or "end_reason" in ('host_ended', 'both_left', 'time_limit', 'error'))
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"id" text PRIMARY KEY,
	"key" text NOT NULL UNIQUE,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL UNIQUE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"email" text NOT NULL UNIQUE,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" text PRIMARY KEY,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "accounts_user_id_idx" ON "accounts" ("user_id");--> statement-breakpoint
CREATE INDEX "call_events_call_occurred_idx" ON "call_events" ("call_id","occurred_at");--> statement-breakpoint
CREATE INDEX "call_participants_user_call_idx" ON "call_participants" ("user_id","call_id");--> statement-breakpoint
CREATE INDEX "calls_host_created_idx" ON "calls" ("host_user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "calls_recording_status_updated_idx" ON "calls" ("recording_status","updated_at");--> statement-breakpoint
CREATE INDEX "calls_purge_after_idx" ON "calls" ("purge_after") WHERE "purged_at" is null;--> statement-breakpoint
CREATE INDEX "sessions_user_id_idx" ON "sessions" ("user_id");--> statement-breakpoint
CREATE INDEX "verifications_identifier_idx" ON "verifications" ("identifier");--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "call_events" ADD CONSTRAINT "call_events_call_id_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "calls"("id");--> statement-breakpoint
ALTER TABLE "call_events" ADD CONSTRAINT "call_events_actor_participant_id_call_participants_id_fkey" FOREIGN KEY ("actor_participant_id") REFERENCES "call_participants"("id");--> statement-breakpoint
ALTER TABLE "call_participants" ADD CONSTRAINT "call_participants_call_id_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "calls"("id");--> statement-breakpoint
ALTER TABLE "call_participants" ADD CONSTRAINT "call_participants_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_host_user_id_users_id_fkey" FOREIGN KEY ("host_user_id") REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;