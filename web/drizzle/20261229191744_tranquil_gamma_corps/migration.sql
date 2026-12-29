CREATE TABLE "webhook_events" (
	"provider" text,
	"event_id" text,
	"type" text NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"payload" jsonb,
	CONSTRAINT "webhook_events_pkey" PRIMARY KEY("provider","event_id")
);
