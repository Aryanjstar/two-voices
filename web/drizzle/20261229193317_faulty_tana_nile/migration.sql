CREATE TABLE "consents" (
	"id" uuid PRIMARY KEY,
	"participant_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"decision" text NOT NULL,
	"notice_version" text NOT NULL,
	"notice_locale" text NOT NULL,
	"adult_confirmed" boolean NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consents_purpose_check" CHECK ("purpose" in ('recording', 'ai_training')),
	CONSTRAINT "consents_decision_check" CHECK ("decision" in ('granted', 'declined', 'withdrawn')),
	CONSTRAINT "consents_locale_check" CHECK ("notice_locale" in ('en', 'hi'))
);
--> statement-breakpoint
CREATE INDEX "consents_participant_purpose_decided_idx" ON "consents" ("participant_id","purpose","decided_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_participant_id_call_participants_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "call_participants"("id");