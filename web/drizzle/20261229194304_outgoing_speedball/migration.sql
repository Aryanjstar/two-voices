CREATE TABLE "media_files" (
	"id" uuid PRIMARY KEY,
	"call_id" uuid NOT NULL,
	"participant_id" uuid,
	"kind" text NOT NULL,
	"source" text,
	"blob_path" text NOT NULL UNIQUE,
	"bytes" integer,
	"duration_ms" integer,
	"sample_rate" integer,
	"bit_depth" integer,
	"sha256" text,
	"is_current" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "server_recordings" (
	"id" uuid PRIMARY KEY,
	"call_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"egress_id" text NOT NULL UNIQUE,
	"status" text NOT NULL,
	"blob_path" text NOT NULL UNIQUE,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"error_code" text,
	CONSTRAINT "server_recordings_kind_check" CHECK ("kind" in ('video', 'dual_audio')),
	CONSTRAINT "server_recordings_status_check" CHECK ("status" in ('starting', 'active', 'complete', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "transcript_turns" (
	"transcript_id" uuid,
	"idx" integer,
	"participant_id" uuid NOT NULL,
	"start_ms" integer NOT NULL,
	"end_ms" integer NOT NULL,
	"text" text NOT NULL,
	"words" jsonb,
	"overlaps" boolean DEFAULT false NOT NULL,
	CONSTRAINT "transcript_turns_pkey" PRIMARY KEY("transcript_id","idx")
);
--> statement-breakpoint
CREATE TABLE "transcripts" (
	"id" uuid PRIMARY KEY,
	"call_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"engine" text NOT NULL,
	"model" text NOT NULL,
	"status" text NOT NULL,
	"is_current" boolean DEFAULT true NOT NULL,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "media_files_call_idx" ON "media_files" ("call_id");--> statement-breakpoint
CREATE INDEX "server_recordings_call_idx" ON "server_recordings" ("call_id");--> statement-breakpoint
ALTER TABLE "media_files" ADD CONSTRAINT "media_files_call_id_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "calls"("id");--> statement-breakpoint
ALTER TABLE "media_files" ADD CONSTRAINT "media_files_participant_id_call_participants_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "call_participants"("id");--> statement-breakpoint
ALTER TABLE "server_recordings" ADD CONSTRAINT "server_recordings_call_id_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "calls"("id");--> statement-breakpoint
ALTER TABLE "transcript_turns" ADD CONSTRAINT "transcript_turns_transcript_id_transcripts_id_fkey" FOREIGN KEY ("transcript_id") REFERENCES "transcripts"("id");--> statement-breakpoint
ALTER TABLE "transcript_turns" ADD CONSTRAINT "transcript_turns_participant_id_call_participants_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "call_participants"("id");--> statement-breakpoint
ALTER TABLE "transcripts" ADD CONSTRAINT "transcripts_call_id_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "calls"("id");