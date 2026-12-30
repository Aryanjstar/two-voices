import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import * as z from "zod";
import { db } from "@/server/db";
import {
  callParticipants,
  calls,
  rateLimits,
  users,
} from "@/server/db/schema";
import { getEnv } from "@/server/env";
import { randomToken, uuidv7 } from "@/server/ids";
import { log } from "@/server/log";
import { applyCallEvent } from "./events";
import { CallFailure } from "./errors";

export type CallKind = "sample" | "interview";
export type CallLanguage = "hi" | "hinglish" | "en";
export type CallStatus = "open" | "live" | "ended" | "cancelled" | "expired";
export type Seat = "a" | "b";

export type CreateCallInput = {
  title: string;
  kind: CallKind;
  language: CallLanguage;
  topic?: string | null;
  keyWords?: string[];
};

export type CallView = {
  id: string;
  title: string;
  kind: CallKind;
  language: CallLanguage;
  topic: string | null;
  keyWords: string[];
  status: CallStatus;
  recordingStatus: string;
  inviteCode: string;
  inviteExpiresAt: string;
  inviteUrl: string;
  hostUserId: string;
  hostName: string;
  userId: string;
  participantId: string;
  seat: Seat;
  partnerName: string | null;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  purgeAfter: string | null;
};

export type CallListItem = {
  id: string;
  title: string;
  language: CallLanguage;
  status: CallStatus;
  recordingStatus: string;
  seat: Seat;
  partnerName: string | null;
  hostName: string;
  inviteUrl: string;
  inviteExpiresAt: string;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  purgeAfter: string | null;
  durationMs: number | null;
  partnerInLobby: boolean;
};

export type InviteView = {
  title: string;
  hostFirstName: string;
  language: CallLanguage;
  expiresAt: string;
  seatFree: boolean;
  status: CallStatus;
};

const LANGUAGE_LABEL: Record<CallLanguage, string> = {
  hi: "Hindi",
  hinglish: "Hinglish",
  en: "English",
};

const createSchema = z.object({
  title: z.string().trim().min(1).max(120),
  kind: z.enum(["sample", "interview"]),
  language: z.enum(["hi", "hinglish", "en"]),
  topic: z.string().trim().max(300).optional().nullable(),
  keyWords: z.array(z.string().trim().min(1).max(64)).max(50).optional(),
});

export function languageLabel(language: CallLanguage): string {
  return LANGUAGE_LABEL[language];
}

export function inviteMessage(title: string, language: CallLanguage): string {
  return `Let's record a conversation: "${title}", in ${languageLabel(language)}. Open this on a laptop with wired headphones if you can.`;
}

export function inviteUrlFor(code: string): string {
  return `${getEnv().APP_URL}/j/${code}`;
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

function effectiveStatus(
  status: string,
  inviteExpiresAt: Date,
  now = new Date(),
): CallStatus {
  if (status === "open" && inviteExpiresAt.getTime() <= now.getTime()) {
    return "expired";
  }
  return status as CallStatus;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

async function loadUser(userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) {
    throw new CallFailure("UNAUTHENTICATED");
  }
  if (!user.emailVerified) {
    throw new CallFailure("FORBIDDEN", "EMAIL_NOT_VERIFIED");
  }
  return user;
}

export async function hitRateLimit(
  key: string,
  windowMs: number,
  max: number,
): Promise<void> {
  const now = Date.now();
  const [row] = await db
    .select()
    .from(rateLimits)
    .where(eq(rateLimits.key, key));
  if (!row || now - row.lastRequest > windowMs) {
    await db
      .insert(rateLimits)
      .values({ id: uuidv7(), key, count: 1, lastRequest: now })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: { count: 1, lastRequest: now },
      });
    return;
  }
  if (row.count >= max) {
    throw new CallFailure("RATE_LIMITED");
  }
  await db
    .update(rateLimits)
    .set({ count: row.count + 1, lastRequest: now })
    .where(eq(rateLimits.key, key));
}

export async function limitInviteLookup(address: string): Promise<void> {
  await hitRateLimit(`invite:${address}`, 60_000, 30);
}

async function toView(
  call: typeof calls.$inferSelect,
  participant: typeof callParticipants.$inferSelect,
): Promise<CallView> {
  const people = await db
    .select()
    .from(callParticipants)
    .where(eq(callParticipants.callId, call.id));
  const host = people.find((person) => person.seat === "a");
  const partner = people.find((person) => person.seat === "b");
  const status = effectiveStatus(call.status, call.inviteExpiresAt);
  return {
    id: call.id,
    title: call.title,
    kind: call.kind as CallKind,
    language: call.language as CallLanguage,
    topic: call.topic,
    keyWords: call.keyWords,
    status,
    recordingStatus: call.recordingStatus,
    inviteCode: call.inviteCode,
    inviteExpiresAt: call.inviteExpiresAt.toISOString(),
    inviteUrl: inviteUrlFor(call.inviteCode),
    hostUserId: call.hostUserId,
    hostName: host?.displayName ?? "",
    userId: participant.userId,
    participantId: participant.id,
    seat: participant.seat as Seat,
    partnerName: partner?.displayName ?? null,
    createdAt: call.createdAt.toISOString(),
    startedAt: call.startedAt?.toISOString() ?? null,
    endedAt: call.endedAt?.toISOString() ?? null,
    purgeAfter: call.purgeAfter?.toISOString() ?? null,
  };
}

export async function createCall(
  userId: string,
  input: CreateCallInput,
): Promise<{ call: CallView; inviteUrl: string }> {
  const user = await loadUser(userId);
  const parsed = createSchema.safeParse({
    ...input,
    topic: input.topic?.trim() ? input.topic.trim() : null,
    keyWords: input.keyWords ?? [],
  });
  if (!parsed.success) {
    throw new CallFailure("VALIDATION", "INVALID_FIELD");
  }

  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recent = await db
    .select({ count: sql<number>`count(*)` })
    .from(calls)
    .where(and(eq(calls.hostUserId, userId), gte(calls.createdAt, dayAgo)));
  if (Number(recent[0]?.count ?? 0) >= 20) {
    throw new CallFailure("RATE_LIMITED");
  }

  const now = new Date();
  const callId = uuidv7();
  const participantId = uuidv7();
  const inviteCode = randomToken(32);
  const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  await db.transaction(async (tx) => {
    await tx.insert(calls).values({
      id: callId,
      hostUserId: userId,
      title: parsed.data.title,
      kind: parsed.data.kind,
      language: parsed.data.language,
      topic: parsed.data.topic ?? null,
      keyWords: parsed.data.keyWords ?? [],
      inviteCode,
      inviteExpiresAt: expires,
      roomName: randomToken(16),
      status: "open",
      recordingStatus: "none",
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(callParticipants).values({
      id: participantId,
      callId,
      userId,
      seat: "a",
      displayName: user.name,
    });
  });

  log("call.created", { call_id: callId, participant_id: participantId });
  const view = await getCallFor(userId, callId);
  if (!view) throw new CallFailure("NOT_FOUND");
  return { call: view, inviteUrl: view.inviteUrl };
}

export async function getCallFor(
  userId: string,
  callId: string,
): Promise<CallView | null> {
  const [row] = await db
    .select({
      call: calls,
      participant: callParticipants,
    })
    .from(callParticipants)
    .innerJoin(calls, eq(calls.id, callParticipants.callId))
    .where(
      and(eq(callParticipants.userId, userId), eq(callParticipants.callId, callId)),
    );
  if (!row || row.call.deletedAt) return null;
  return toView(row.call, row.participant);
}

/** In the call now, or in the lobby within the last 15 seconds. */
export function isHere(
  person: typeof callParticipants.$inferSelect | undefined,
  now: number,
): boolean {
  if (!person) return false;
  if (person.firstJoinedAt && !person.lastLeftAt) return true;
  return Boolean(
    person.lastSeenAt && now - person.lastSeenAt.getTime() <= 15_000,
  );
}

export async function listCallsFor(
  userId: string,
  cursor?: string | null,
): Promise<CallListItem[]> {
  await loadUser(userId);
  const filters = [eq(callParticipants.userId, userId)];
  if (cursor) {
    const before = new Date(cursor);
    if (!Number.isNaN(before.getTime())) {
      filters.push(lt(calls.createdAt, before));
    }
  }
  const rows = await db
    .select({
      call: calls,
      participant: callParticipants,
    })
    .from(callParticipants)
    .innerJoin(calls, eq(calls.id, callParticipants.callId))
    .where(and(...filters))
    .orderBy(desc(calls.createdAt))
    .limit(20);

  const items: CallListItem[] = [];
  for (const row of rows) {
    if (row.call.deletedAt) continue;
    const view = await toView(row.call, row.participant);
    const durationMs =
      row.call.startedAt && row.call.endedAt
        ? row.call.endedAt.getTime() - row.call.startedAt.getTime()
        : null;
    const people = await db
      .select()
      .from(callParticipants)
      .where(eq(callParticipants.callId, row.call.id));
    const partner = people.find((person) => person.id !== row.participant.id);
    const partnerInLobby = isHere(partner, Date.now());
    items.push({
      id: view.id,
      title: view.title,
      language: view.language,
      status: view.status,
      recordingStatus: view.recordingStatus,
      seat: view.seat,
      partnerName: view.partnerName,
      hostName: view.hostName,
      inviteUrl: view.inviteUrl,
      inviteExpiresAt: view.inviteExpiresAt,
      createdAt: view.createdAt,
      startedAt: view.startedAt,
      endedAt: view.endedAt,
      purgeAfter: view.purgeAfter,
      durationMs,
      partnerInLobby,
    });
  }
  return items;
}

export async function getCallForInvite(
  userId: string,
  code: string,
): Promise<CallView | null> {
  const [call] = await db
    .select({ id: calls.id })
    .from(calls)
    .where(eq(calls.inviteCode, code));
  if (!call) return null;
  return getCallFor(userId, call.id);
}

export async function getInvite(code: string): Promise<InviteView | null> {
  const [call] = await db.select().from(calls).where(eq(calls.inviteCode, code));
  if (!call || call.deletedAt) return null;
  const people = await db
    .select()
    .from(callParticipants)
    .where(eq(callParticipants.callId, call.id));
  const host = people.find((person) => person.seat === "a");
  const status = effectiveStatus(call.status, call.inviteExpiresAt);
  return {
    title: call.title,
    hostFirstName: firstName(host?.displayName ?? "Someone"),
    language: call.language as CallLanguage,
    expiresAt: call.inviteExpiresAt.toISOString(),
    seatFree:
      !people.some((person) => person.seat === "b") &&
      (status === "open" || status === "live"),
    status,
  };
}

export async function acceptInvite(
  userId: string,
  code: string,
): Promise<{ call: CallView }> {
  const user = await loadUser(userId);

  const callId = await db.transaction(async (tx) => {
    const [call] = await tx
      .select()
      .from(calls)
      .where(eq(calls.inviteCode, code))
      .for("update");
    if (!call || call.deletedAt) {
      throw new CallFailure("NOT_FOUND", undefined, "We can't find this conversation.");
    }

    const status = effectiveStatus(call.status, call.inviteExpiresAt);
    if (status === "expired") {
      throw new CallFailure(
        "GONE",
        "INVITE_EXPIRED",
        "This link has expired.",
      );
    }
    if (status === "cancelled") {
      throw new CallFailure(
        "GONE",
        "INVITE_EXPIRED",
        "This conversation has ended.",
      );
    }
    if (status === "ended") {
      throw new CallFailure("CONFLICT", "CALL_ENDED", "This conversation has ended.");
    }

    const people = await tx
      .select()
      .from(callParticipants)
      .where(eq(callParticipants.callId, call.id));
    const existing = people.find((person) => person.userId === userId);
    if (existing) {
      if (status !== "open" && status !== "live") {
        throw new CallFailure(
          "GONE",
          "INVITE_EXPIRED",
          "This conversation has ended.",
        );
      }
      return call.id;
    }

    if (people.some((person) => person.seat === "b")) {
      throw new CallFailure("CONFLICT", "CALL_FULL", "This conversation is full.");
    }

    try {
      await tx.insert(callParticipants).values({
        id: uuidv7(),
        callId: call.id,
        userId,
        seat: "b",
        displayName: user.name,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new CallFailure("CONFLICT", "CALL_FULL", "This conversation is full.");
      }
      throw error;
    }
    return call.id;
  });

  const view = await getCallFor(userId, callId);
  if (!view) throw new CallFailure("NOT_FOUND");
  log("call.joined", { call_id: view.id });
  return { call: view };
}

export async function cancelCall(userId: string, callId: string): Promise<CallView> {
  const view = await getCallFor(userId, callId);
  if (!view) {
    throw new CallFailure("NOT_FOUND");
  }
  if (view.seat !== "a") {
    throw new CallFailure("FORBIDDEN", "HOST_ONLY");
  }
  if (view.status !== "open") {
    throw new CallFailure("CONFLICT", "CALL_ENDED");
  }
  await applyCallEvent(callId, { type: "cancelled" });
  const updated = await getCallFor(userId, callId);
  if (!updated) throw new CallFailure("NOT_FOUND");
  return updated;
}

export function isInAppBrowser(userAgent: string | null): boolean {
  if (!userAgent) return false;
  return /Instagram|LinkedInApp|FBAN|FBAV|Line\//i.test(userAgent);
}
