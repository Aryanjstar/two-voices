import { and, eq, inArray, isNotNull, lte } from "drizzle-orm";
import { applyCallEvent } from "@/server/calls/events";
import { db } from "@/server/db";
import { callParticipants, calls } from "@/server/db/schema";
import { deleteRoom } from "@/server/livekit/client";
import { log } from "@/server/log";
import { processCall } from "@/server/recording/process";
import { alertStuck, purgeDueCalls } from "@/server/recording/purge";
import { maybeStartRecording, stopRecording } from "@/server/recording/service";

export const TICKER_INTERVAL_MS = 30_000;
const TIME_LIMIT_MS = 60 * 60 * 1000;
const EMPTY_LIMIT_MS = 2 * 60 * 1000;

let timer: ReturnType<typeof setInterval> | undefined;
let running = false;

async function expireOpenCalls(now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: calls.id })
      .from(calls)
      .where(and(eq(calls.status, "open"), lte(calls.inviteExpiresAt, now)))
      .for("update", { skipLocked: true });
    for (const row of rows) {
      await applyCallEvent(row.id, { type: "expired", at: now }, tx);
    }
  });
}

async function endTimedOutCalls(now: Date): Promise<void> {
  const cutoff = new Date(now.getTime() - TIME_LIMIT_MS);
  const ended: { id: string; roomName: string }[] = [];
  await db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: calls.id, roomName: calls.roomName })
      .from(calls)
      .where(
        and(
          eq(calls.status, "live"),
          isNotNull(calls.startedAt),
          lte(calls.startedAt, cutoff),
        ),
      )
      .for("update", { skipLocked: true });
    for (const row of rows) {
      await applyCallEvent(
        row.id,
        { type: "ended", reason: "time_limit", at: now },
        tx,
      );
      ended.push(row);
    }
  });
  for (const row of ended) {
    await stopRecording(row.id);
    await deleteRoom(row.roomName);
  }
}

async function endEmptyCalls(now: Date): Promise<void> {
  const live = await db
    .select({ id: calls.id })
    .from(calls)
    .where(eq(calls.status, "live"));

  for (const call of live) {
    let roomName: string | undefined;
    await db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(calls)
        .where(and(eq(calls.id, call.id), eq(calls.status, "live")))
        .for("update", { skipLocked: true });
      if (!locked) return;

      const people = await tx
        .select()
        .from(callParticipants)
        .where(eq(callParticipants.callId, call.id));
      const joined = people.filter((person) => person.firstJoinedAt);
      if (joined.length === 0) return;
      if (joined.some((person) => !person.lastLeftAt)) return;

      const lastLeft = Math.max(
        ...joined.map((person) => person.lastLeftAt!.getTime()),
      );
      if (now.getTime() - lastLeft < EMPTY_LIMIT_MS) return;

      if (locked.recordingStatus === "none") {
        await applyCallEvent(call.id, { type: "reopened", at: now }, tx);
        return;
      }

      await applyCallEvent(
        call.id,
        { type: "ended", reason: "both_left", at: now },
        tx,
      );
      roomName = locked.roomName;
    });
    if (roomName) {
      await stopRecording(call.id);
      await deleteRoom(roomName);
    }
  }
}

async function retryAndProcess(): Promise<void> {
  const starting = await db
    .select({ id: calls.id })
    .from(calls)
    .where(eq(calls.recordingStatus, "starting"));
  for (const call of starting) {
    await maybeStartRecording(call.id);
  }

  const pending = await db
    .select({ id: calls.id })
    .from(calls)
    .where(inArray(calls.recordingStatus, ["processing", "uploading"]));
  for (const call of pending) {
    await processCall(call.id);
  }
}

export async function runTickerOnce(now = new Date()): Promise<void> {
  if (running) return;
  running = true;
  try {
    await expireOpenCalls(now);
    await endTimedOutCalls(now);
    await endEmptyCalls(now);
    await retryAndProcess();
    await purgeDueCalls(now);
    await alertStuck(now);
  } catch (error) {
    log("ticker.failed", {
      error_code: error instanceof Error ? error.name : "error",
    });
  } finally {
    running = false;
  }
}

export function startTicker(): void {
  if (timer) return;
  void runTickerOnce();
  timer = setInterval(() => {
    void runTickerOnce();
  }, TICKER_INTERVAL_MS);
  timer.unref?.();
}
