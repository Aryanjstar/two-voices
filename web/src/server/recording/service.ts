import { and, eq, inArray } from "drizzle-orm";
import { bothAgreed } from "@/server/calls/consent";
import { CallFailure } from "@/server/calls/errors";
import { applyCallEvent } from "@/server/calls/events";
import { getCallFor } from "@/server/calls/service";
import { db } from "@/server/db";
import { withLock } from "@/server/db/lock";
import {
  callParticipants,
  calls,
  serverRecordings,
} from "@/server/db/schema";
import { uuidv7 } from "@/server/ids";
import { connectedIdentities } from "@/server/livekit/client";
import {
  startDualAudioEgress,
  startVideoEgress,
  stopEgress,
} from "@/server/livekit/egress";
import { log } from "@/server/log";

const STARTABLE = ["none", "starting"] as const;

async function setRecordingStatus(
  callId: string,
  from: string[],
  to: string,
): Promise<boolean> {
  const updated = await db
    .update(calls)
    .set({ recordingStatus: to, updatedAt: new Date() })
    .where(and(eq(calls.id, callId), inArray(calls.recordingStatus, from)))
    .returning({ id: calls.id });
  return updated.length > 0;
}

/** Someone in the call pressed "Start recording". */
export async function startRecording(
  userId: string,
  callId: string,
): Promise<string> {
  const view = await getCallFor(userId, callId);
  if (!view) throw new CallFailure("NOT_FOUND");
  if (view.status !== "open" && view.status !== "live") {
    throw new CallFailure("CONFLICT", "CALL_ENDED");
  }
  if (view.recordingStatus === "none") {
    if (!(await bothAgreed(callId))) {
      throw new CallFailure(
        "CONFLICT",
        "CONSENT_MISSING",
        "Both of you need to agree to recording first.",
      );
    }
    if (!(await maybeStartRecording(callId))) return "starting";
  }
  const after = await getCallFor(userId, callId);
  if (!after || after.recordingStatus === "none") {
    throw new CallFailure(
      "CONFLICT",
      "PARTNER_ABSENT",
      "Both of you need to be in the call.",
    );
  }
  return after.recordingStatus;
}

/** Returns false when the other person's press is already starting it. */
export async function maybeStartRecording(callId: string): Promise<boolean> {
  return withLock(`start:${callId}`, () => startOnce(callId));
}

async function startOnce(callId: string): Promise<void> {
  const [call] = await db.select().from(calls).where(eq(calls.id, callId));
  if (!call || call.deletedAt) return;
  if (call.status !== "live" && call.status !== "open") return;
  if (!STARTABLE.includes(call.recordingStatus as (typeof STARTABLE)[number])) {
    return;
  }
  if (!(await bothAgreed(callId))) return;

  const people = await db
    .select()
    .from(callParticipants)
    .where(eq(callParticipants.callId, callId));
  const seatA = people.find((person) => person.seat === "a");
  const seatB = people.find((person) => person.seat === "b");
  if (!seatA || !seatB) return;
  const here = await connectedIdentities(call.roomName);
  if (!here.includes(seatA.id) || !here.includes(seatB.id)) return;
  await applyCallEvent(callId, { type: "started" });

  const existing = await db
    .select()
    .from(serverRecordings)
    .where(
      and(
        eq(serverRecordings.callId, callId),
        inArray(serverRecordings.status, ["starting", "active"]),
      ),
    );
  if (existing.length > 0 && call.recordingStatus === "recording") return;

  await setRecordingStatus(callId, ["none", "starting"], "starting");

  const stamp = Date.now().toString(36);
  try {
    if (!existing.some((row) => row.kind === "dual_audio")) {
      const path = `calls/${callId}/audio-${stamp}.ogg`;
      const egressId = await startDualAudioEgress({
        roomName: call.roomName,
        seatA: seatA.id,
        seatB: seatB.id,
        filepath: path,
      });
      await db.insert(serverRecordings).values({
        id: uuidv7(),
        callId,
        kind: "dual_audio",
        egressId,
        status: "starting",
        blobPath: path,
        startedAt: new Date(),
      });
    }
    if (!existing.some((row) => row.kind === "video")) {
      const path = `calls/${callId}/video-${stamp}.mp4`;
      const egressId = await startVideoEgress({
        roomName: call.roomName,
        filepath: path,
      });
      await db.insert(serverRecordings).values({
        id: uuidv7(),
        callId,
        kind: "video",
        egressId,
        status: "starting",
        blobPath: path,
        startedAt: new Date(),
      });
    }
    log("recording.starting", { call_id: callId });
  } catch (error) {
    log("recording.start_failed", {
      call_id: callId,
      error_code: error instanceof Error ? error.name : "error",
    });
  }
}

export async function stopRecording(callId: string): Promise<void> {
  const rows = await db
    .select()
    .from(serverRecordings)
    .where(
      and(
        eq(serverRecordings.callId, callId),
        inArray(serverRecordings.status, ["starting", "active"]),
      ),
    );
  for (const row of rows) {
    await stopEgress(row.egressId);
  }
  const [call] = await db.select().from(calls).where(eq(calls.id, callId));
  if (!call) return;
  if (call.recordingStatus === "recording" || call.recordingStatus === "starting") {
    await db
      .update(calls)
      .set({
        recordingStatus: rows.length > 0 || call.recordingStatus === "recording"
          ? "uploading"
          : "failed",
        updatedAt: new Date(),
      })
      .where(eq(calls.id, callId));
  }
}

export async function applyRecordingEvent(input: {
  egressId: string;
  status: "active" | "complete" | "failed";
  errorCode?: string;
}): Promise<void> {
  const [row] = await db
    .select()
    .from(serverRecordings)
    .where(eq(serverRecordings.egressId, input.egressId));
  if (!row) return;

  await db
    .update(serverRecordings)
    .set({
      status: input.status,
      endedAt:
        input.status === "complete" || input.status === "failed"
          ? new Date()
          : row.endedAt,
      errorCode: input.errorCode ?? row.errorCode,
    })
    .where(eq(serverRecordings.id, row.id));

  if (input.status === "active") {
    await setRecordingStatus(row.callId, ["starting", "recording"], "recording");
    log("recording.active", { call_id: row.callId });
    return;
  }

  const siblings = await db
    .select()
    .from(serverRecordings)
    .where(eq(serverRecordings.callId, row.callId));
  const pending = siblings.some(
    (item) => item.status === "starting" || item.status === "active",
  );
  if (pending) return;

  const audioOk = siblings.some(
    (item) => item.kind === "dual_audio" && item.status === "complete",
  );
  await db
    .update(calls)
    .set({
      recordingStatus: audioOk ? "processing" : "failed",
      updatedAt: new Date(),
    })
    .where(eq(calls.id, row.callId));
  log(audioOk ? "recording.complete" : "recording.failed", {
    call_id: row.callId,
  });
  if (audioOk) {
    // Start now; the ticker picks it up again if this copy stops halfway.
    const { processCall } = await import("./process");
    void processCall(row.callId).catch((error: unknown) =>
      log("call.process_failed", {
        call_id: row.callId,
        error_code: error instanceof Error ? error.name : "error",
      }),
    );
  }
}
