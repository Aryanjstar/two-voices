import { and, eq, sql } from "drizzle-orm";
import type { WebhookEvent } from "livekit-server-sdk";
import { applyCallEvent } from "@/server/calls/events";
import { CallFailure } from "@/server/calls/errors";
import { db } from "@/server/db";
import { callParticipants, calls, webhookEvents } from "@/server/db/schema";
import { log } from "@/server/log";
import { livekitConfigured, receiveWebhook } from "./client";

function isCallParticipantId(identity: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    identity,
  );
}

function eventTime(event: WebhookEvent): Date {
  const raw = event.createdAt;
  const seconds =
    typeof raw === "bigint"
      ? Number(raw)
      : typeof raw === "number"
        ? raw
        : Number(raw ?? 0);
  if (!Number.isFinite(seconds) || seconds <= 0) return new Date();
  return new Date(seconds * 1000);
}

function reducedPayload(event: WebhookEvent): Record<string, unknown> {
  return {
    event: event.event,
    room: event.room?.name ?? null,
    identity: event.participant?.identity ?? null,
    createdAt: event.createdAt ? String(event.createdAt) : null,
  };
}

async function markJoined(
  callId: string,
  participantId: string,
  at: Date,
): Promise<void> {
  const [person] = await db
    .select()
    .from(callParticipants)
    .where(
      and(
        eq(callParticipants.id, participantId),
        eq(callParticipants.callId, callId),
      ),
    );
  if (!person) return;
  // Not compared with lastSeenAt: the lobby updates that until the moment they join.
  if (person.lastLeftAt && person.lastLeftAt.getTime() > at.getTime()) return;

  await db
    .update(callParticipants)
    .set({
      firstJoinedAt: person.firstJoinedAt ?? at,
      lastSeenAt: at,
      lastLeftAt: null,
    })
    .where(eq(callParticipants.id, participantId));
  // One person waiting alone has not started the call, so the invite stays open.
  const people = await db
    .select()
    .from(callParticipants)
    .where(eq(callParticipants.callId, callId));
  const present = people.filter((row) => row.firstJoinedAt && !row.lastLeftAt);
  if (present.length === 2) {
    await applyCallEvent(callId, { type: "started", at });
  }
  log("call.join", { call_id: callId, participant_id: participantId });
}

async function markLeft(
  callId: string,
  participantId: string,
  at: Date,
): Promise<void> {
  const [person] = await db
    .select()
    .from(callParticipants)
    .where(
      and(
        eq(callParticipants.id, participantId),
        eq(callParticipants.callId, callId),
      ),
    );
  if (!person) return;
  if (person.lastLeftAt && person.lastLeftAt.getTime() >= at.getTime()) return;
  const [rejoined] = await db
    .select({ eventId: webhookEvents.eventId })
    .from(webhookEvents)
    .where(
      and(
        eq(webhookEvents.type, "participant_joined"),
        sql`${webhookEvents.payload}->>'identity' = ${participantId}`,
        sql`(${webhookEvents.payload}->>'createdAt')::bigint > ${Math.floor(at.getTime() / 1000)}`,
      ),
    )
    .limit(1);
  if (rejoined) return;

  await db
    .update(callParticipants)
    .set({ lastLeftAt: at, lastSeenAt: person.lastSeenAt ?? at })
    .where(eq(callParticipants.id, participantId));
  log("call.leave", { call_id: callId, participant_id: participantId });
}

async function applyWebhookEvent(event: WebhookEvent): Promise<void> {
  const roomName = event.room?.name ?? event.egressInfo?.roomName;
  if (!roomName) return;
  const [call] = await db
    .select()
    .from(calls)
    .where(eq(calls.roomName, roomName));
  if (!call || call.deletedAt) return;

  const at = eventTime(event);
  const identity = event.participant?.identity;

  if (
    (event.event === "participant_joined" || event.event === "room_started") &&
    identity
  ) {
    if (!isCallParticipantId(identity)) return;
    if (call.status === "ended" || call.status === "cancelled" || call.status === "expired") {
      return;
    }
    await markJoined(call.id, identity, at);
    return;
  }

  if (
    event.event === "participant_left" ||
    event.event === "participant_connection_aborted"
  ) {
    if (!identity || !isCallParticipantId(identity)) return;
    await markLeft(call.id, identity, at);
    return;
  }

  // With nothing recorded, a refresh or a short network cut must not end it here:
  // the ticker ends it once both have been gone for two minutes.
  if (
    event.event === "room_finished" &&
    call.status === "live" &&
    call.recordingStatus !== "none"
  ) {
    const people = await db
      .select()
      .from(callParticipants)
      .where(eq(callParticipants.callId, call.id));
    const anyonePresent = people.some(
      (person) => person.firstJoinedAt && !person.lastLeftAt,
    );
    if (!anyonePresent) {
      await applyCallEvent(call.id, { type: "ended", reason: "both_left", at });
      const { stopRecording } = await import("@/server/recording/service");
      await stopRecording(call.id);
    }
    return;
  }

  if (
    event.event === "egress_started" ||
    event.event === "egress_updated" ||
    event.event === "egress_ended"
  ) {
    const egressId = event.egressInfo?.egressId;
    if (!egressId) return;
    const { applyRecordingEvent } = await import("@/server/recording/service");
    const status = event.egressInfo?.status;
    if (event.event === "egress_ended") {
      const failed =
        status === 4 || status === 5 || Boolean(event.egressInfo?.error);
      await applyRecordingEvent({
        egressId,
        status: failed ? "failed" : "complete",
        errorCode: event.egressInfo?.error || undefined,
      });
      return;
    }
    await applyRecordingEvent({ egressId, status: "active" });
  }
}

export async function handleLivekitWebhook(
  rawBody: string,
  authHeader: string | null,
): Promise<void> {
  if (!livekitConfigured()) {
    throw new CallFailure("UNAVAILABLE", "CALLS_DOWN");
  }

  let event: WebhookEvent;
  try {
    event = await receiveWebhook(rawBody, authHeader);
  } catch {
    throw new CallFailure("UNAUTHENTICATED");
  }

  if (!event.id) {
    throw new CallFailure("VALIDATION", "INVALID_FIELD");
  }

  const inserted = await db
    .insert(webhookEvents)
    .values({
      provider: "livekit",
      eventId: event.id,
      type: event.event || "unknown",
      payload: reducedPayload(event),
    })
    .onConflictDoNothing()
    .returning({ eventId: webhookEvents.eventId });

  if (inserted.length === 0) return;

  await applyWebhookEvent(event);
  await db
    .update(webhookEvents)
    .set({ processedAt: new Date() })
    .where(
      and(
        eq(webhookEvents.provider, "livekit"),
        eq(webhookEvents.eventId, event.id),
      ),
    );
}
