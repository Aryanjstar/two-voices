import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, desc, eq } from "drizzle-orm";
import * as z from "zod";
import { db } from "@/server/db";
import { callParticipants, consents } from "@/server/db/schema";
import { uuidv7 } from "@/server/ids";
import { log } from "@/server/log";
import { CallFailure } from "./errors";
import { getCallFor, isHere } from "./service";

export const NOTICE_VERSION = "2027-01";

export type ConsentPurpose = "recording" | "ai_training";
export type ConsentDecision = "granted" | "declined" | "withdrawn";
export type NoticeLocale = "en" | "hi";

export type ConsentNotice = {
  version: string;
  locale: NoticeLocale;
  title: string;
  paragraphs: string[];
  record: string;
  training: string;
  trainingHint: string;
  adult: string;
  hindiLink: string;
};

export type ConsentState = {
  recording: ConsentDecision | null;
  aiTraining: ConsentDecision | null;
  adultConfirmed: boolean;
  noticeVersion: string | null;
  noticeLocale: NoticeLocale | null;
};

const consentSchema = z.object({
  noticeVersion: z.literal(NOTICE_VERSION),
  noticeLocale: z.enum(["en", "hi"]),
  adultConfirmed: z.boolean(),
  decisions: z
    .array(
      z.object({
        purpose: z.enum(["recording", "ai_training"]),
        decision: z.enum(["granted", "declined", "withdrawn"]),
      }),
    )
    .min(1)
    .max(2),
});

export async function loadNotice(locale: NoticeLocale): Promise<ConsentNotice> {
  const file = path.join(
    process.cwd(),
    "content",
    "consent",
    `${NOTICE_VERSION}.${locale}.json`,
  );
  const raw = await readFile(file, "utf8");
  return JSON.parse(raw) as ConsentNotice;
}

async function participantFor(userId: string, callId: string) {
  const view = await getCallFor(userId, callId);
  if (!view) throw new CallFailure("NOT_FOUND");
  const [person] = await db
    .select()
    .from(callParticipants)
    .where(
      and(
        eq(callParticipants.userId, userId),
        eq(callParticipants.callId, callId),
      ),
    );
  if (!person) throw new CallFailure("NOT_FOUND");
  return { view, person };
}

async function latestDecision(
  participantId: string,
  purpose: ConsentPurpose,
): Promise<{
  decision: ConsentDecision;
  adultConfirmed: boolean;
  noticeVersion: string;
  noticeLocale: NoticeLocale;
} | null> {
  const [row] = await db
    .select()
    .from(consents)
    .where(
      and(eq(consents.participantId, participantId), eq(consents.purpose, purpose)),
    )
    .orderBy(desc(consents.decidedAt))
    .limit(1);
  if (!row) return null;
  return {
    decision: row.decision as ConsentDecision,
    adultConfirmed: row.adultConfirmed,
    noticeVersion: row.noticeVersion,
    noticeLocale: row.noticeLocale as NoticeLocale,
  };
}

export async function consentStateFor(
  participantId: string,
): Promise<ConsentState> {
  const recording = await latestDecision(participantId, "recording");
  const training = await latestDecision(participantId, "ai_training");
  return {
    recording: recording?.decision ?? null,
    aiTraining: training?.decision ?? null,
    adultConfirmed: recording?.adultConfirmed ?? false,
    noticeVersion: recording?.noticeVersion ?? null,
    noticeLocale: recording?.noticeLocale ?? null,
  };
}

/** The participant ids of everyone whose latest answer allows recording. */
export async function agreedToRecord(callId: string): Promise<string[]> {
  const people = await db
    .select()
    .from(callParticipants)
    .where(eq(callParticipants.callId, callId));
  const agreed: string[] = [];
  for (const person of people) {
    const latest = await latestDecision(person.id, "recording");
    if (latest?.decision === "granted" && latest.adultConfirmed) {
      agreed.push(person.id);
    }
  }
  return agreed;
}

export async function bothAgreed(callId: string): Promise<boolean> {
  return (await agreedToRecord(callId)).length === 2;
}

export async function saveConsents(
  userId: string,
  callId: string,
  body: unknown,
): Promise<ConsentState> {
  const parsed = consentSchema.safeParse(body);
  if (!parsed.success) {
    throw new CallFailure("VALIDATION", "INVALID_FIELD");
  }
  const { view, person } = await participantFor(userId, callId);
  if (view.status === "cancelled" || view.status === "expired") {
    throw new CallFailure("CONFLICT", "CALL_ENDED");
  }

  const recording = parsed.data.decisions.find((item) => item.purpose === "recording");
  if (recording?.decision === "granted" && !parsed.data.adultConfirmed) {
    throw new CallFailure(
      "VALIDATION",
      "INVALID_FIELD",
      "Confirm you are 18 or older before agreeing to recording.",
    );
  }

  const now = new Date();
  await db.insert(consents).values(
    parsed.data.decisions.map((item) => ({
      id: uuidv7(),
      participantId: person.id,
      purpose: item.purpose,
      decision: item.decision,
      noticeVersion: parsed.data.noticeVersion,
      noticeLocale: parsed.data.noticeLocale,
      adultConfirmed: parsed.data.adultConfirmed,
      decidedAt: now,
    })),
  );
  log("call.consent", { call_id: callId, participant_id: person.id });
  const withdrawn = parsed.data.decisions.some(
    (item) => item.purpose === "recording" && item.decision === "withdrawn",
  );
  if (withdrawn) {
    const { withdrawRecording } = await import("./share");
    await withdrawRecording(userId, callId);
  }
  return consentStateFor(person.id);
}

export async function recordPresence(
  userId: string,
  callId: string,
): Promise<{ partnerHere: boolean; partnerName: string | null }> {
  const { person } = await participantFor(userId, callId);
  const now = new Date();
  await db
    .update(callParticipants)
    .set({ lastSeenAt: now })
    .where(eq(callParticipants.id, person.id));

  const others = await db
    .select()
    .from(callParticipants)
    .where(eq(callParticipants.callId, callId));
  const partner = others.find((row) => row.id !== person.id);
  return {
    partnerHere: isHere(partner, now.getTime()),
    partnerName: partner?.displayName ?? null,
  };
}
