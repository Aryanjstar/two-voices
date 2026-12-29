import { and, eq } from "drizzle-orm";
import * as z from "zod";
import { db } from "@/server/db";
import { callEvents, callParticipants, calls } from "@/server/db/schema";
import { uuidv7 } from "@/server/ids";
import {
  ROOM_TOKEN_TTL_MS,
  deleteRoom,
  livekitConfigured,
  livekitServerUrl,
  mintRoomToken,
} from "@/server/livekit/client";
import { log } from "@/server/log";
import { applyCallEvent } from "./events";
import { CallFailure } from "./errors";
import { getCallFor, type CallView } from "./service";

const tokenSchema = z.object({
  captureMode: z.enum(["studio", "standard"]),
  clientInfo: z
    .object({
      browser: z.string().trim().min(1).max(32).optional(),
      os: z.string().trim().min(1).max(32).optional(),
      sampleRate: z.number().int().positive().max(192000).optional(),
      bluetoothSuspected: z.boolean().optional(),
    })
    .optional(),
});

const clientEventsSchema = z.object({
  events: z
    .array(
      z.object({
        type: z.enum([
          "device_problem",
          "network_quality",
          "reconnect",
          "leave",
        ]),
        rttMs: z.number().nonnegative().max(60_000).optional(),
        packetLoss: z.number().nonnegative().max(1).optional(),
        jitterMs: z.number().nonnegative().max(60_000).optional(),
        bitrateKbps: z.number().nonnegative().max(100_000).optional(),
        errorCode: z.string().trim().min(1).max(64).optional(),
      }),
    )
    .min(1)
    .max(50),
});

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
  const [call] = await db.select().from(calls).where(eq(calls.id, callId));
  if (!call) throw new CallFailure("NOT_FOUND");
  return { view, person, call };
}

function assertJoinable(view: CallView): void {
  if (view.status === "expired") {
    throw new CallFailure("GONE", "INVITE_EXPIRED", "This link has expired.");
  }
  if (view.status === "cancelled" || view.status === "ended") {
    throw new CallFailure(
      "CONFLICT",
      "CALL_ENDED",
      "This conversation has ended.",
    );
  }
}

export async function issueRoomToken(
  userId: string,
  callId: string,
  body: unknown,
): Promise<{ serverUrl: string; token: string; expiresInMs: number }> {
  const parsed = tokenSchema.safeParse(body);
  if (!parsed.success) {
    throw new CallFailure("VALIDATION", "INVALID_FIELD");
  }
  const { view, person, call } = await participantFor(userId, callId);
  assertJoinable(view);
  if (!livekitConfigured()) {
    throw new CallFailure("UNAVAILABLE", "CALLS_DOWN");
  }

  await db
    .update(callParticipants)
    .set({
      captureMode: parsed.data.captureMode,
      clientInfo: parsed.data.clientInfo ?? person.clientInfo,
    })
    .where(eq(callParticipants.id, person.id));

  const token = await mintRoomToken({
    identity: person.id,
    roomName: call.roomName,
    name: person.displayName,
  });
  log("call.token", { call_id: callId, participant_id: person.id });
  return {
    serverUrl: livekitServerUrl(),
    token,
    expiresInMs: ROOM_TOKEN_TTL_MS,
  };
}

export async function endCallForBoth(
  userId: string,
  callId: string,
): Promise<CallView> {
  const { view, person, call } = await participantFor(userId, callId);
  if (view.seat !== "a") {
    throw new CallFailure("FORBIDDEN", "HOST_ONLY");
  }
  if (view.status === "ended") {
    return view;
  }
  if (view.status !== "open" && view.status !== "live") {
    throw new CallFailure("CONFLICT", "CALL_ENDED");
  }
  await applyCallEvent(callId, { type: "ended", reason: "host_ended" });
  const { stopRecording } = await import("@/server/recording/service");
  await stopRecording(callId);
  await deleteRoom(call.roomName);
  log("call.ended", {
    call_id: callId,
    participant_id: person.id,
    error_code: "host_ended",
  });
  const updated = await getCallFor(userId, callId);
  if (!updated) throw new CallFailure("NOT_FOUND");
  return updated;
}

export async function recordClientEvents(
  userId: string,
  callId: string,
  body: unknown,
): Promise<void> {
  const parsed = clientEventsSchema.safeParse(body);
  if (!parsed.success) {
    throw new CallFailure("VALIDATION", "INVALID_FIELD");
  }
  const { person } = await participantFor(userId, callId);
  const now = new Date();
  await db.insert(callEvents).values(
    parsed.data.events.map((event) => ({
      id: uuidv7(),
      callId,
      actorParticipantId: person.id,
      type: event.type,
      occurredAt: now,
      data: {
        rttMs: event.rttMs,
        packetLoss: event.packetLoss,
        jitterMs: event.jitterMs,
        bitrateKbps: event.bitrateKbps,
        errorCode: event.errorCode,
      },
    })),
  );
  log("call.client_event", { call_id: callId, participant_id: person.id });
}
