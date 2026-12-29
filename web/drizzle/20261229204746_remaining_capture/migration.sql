CREATE TABLE "capture_chunks" (
	"take_id" uuid,
	"seq" integer,
	"first_frame" bigint NOT NULL,
	"frame_count" integer NOT NULL,
	"bytes" integer NOT NULL,
	"sha256" text NOT NULL,
	"blob_path" text NOT NULL,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "capture_chunks_pkey" PRIMARY KEY("take_id","seq")
);
--> statement-breakpoint
CREATE TABLE "capture_takes" (
	"id" uuid PRIMARY KEY,
	"participant_id" uuid NOT NULL,
	"take_no" integer NOT NULL,
	"sample_rate" integer NOT NULL,
	"sample_format" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"final_chunk_count" integer,
	"final_frame_count" integer,
	"status" text NOT NULL,
	CONSTRAINT "capture_takes_participant_take_uidx" UNIQUE("participant_id","take_no"),
	CONSTRAINT "capture_takes_status_check" CHECK ("status" in ('open', 'closed', 'complete', 'incomplete'))
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY,
	"call_id" uuid NOT NULL,
	"step" text NOT NULL,
	"status" text NOT NULL,
	"run_no" integer DEFAULT 1 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"run_after" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_until" timestamp with time zone,
	"error_code" text,
	"trace_id" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "jobs_call_step_uidx" UNIQUE("call_id","step"),
	CONSTRAINT "jobs_step_check" CHECK ("step" in ('assemble', 'align', 'analyse', 'publish_audio', 'transcribe', 'package', 'denoise')),
	CONSTRAINT "jobs_status_check" CHECK ("status" in ('queued', 'running', 'done', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "quality_reports" (
	"participant_id" uuid PRIMARY KEY,
	"grade" text NOT NULL,
	"reasons" text[] DEFAULT '{}'::text[] NOT NULL,
	"speech_ms" integer,
	"snr_db" integer,
	"clipped_ratio" integer,
	"loudness_lufs" integer,
	"bandwidth_hz" integer,
	"dropout_ms" integer,
	"bleed_db" integer,
	"align_error_ms" integer,
	"squim" jsonb,
	"analyser_version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN "view_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "share_links" ADD COLUMN "last_viewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "capture_chunks" ADD CONSTRAINT "capture_chunks_take_id_capture_takes_id_fkey" FOREIGN KEY ("take_id") REFERENCES "capture_takes"("id");--> statement-breakpoint
ALTER TABLE "capture_takes" ADD CONSTRAINT "capture_takes_participant_id_call_participants_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "call_participants"("id");--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_call_id_calls_id_fkey" FOREIGN KEY ("call_id") REFERENCES "calls"("id");--> statement-breakpoint
ALTER TABLE "quality_reports" ADD CONSTRAINT "quality_reports_participant_id_call_participants_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "call_participants"("id");