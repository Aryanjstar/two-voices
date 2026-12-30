import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { calls } from "@/server/db/schema";
import { log } from "@/server/log";

export type CallEndReason = "host_ended" | "both_left" | "time_limit" | "error";

export type CallStatusEvent =
  | { type: "started"; at?: Date }
  | { type: "reopened"; at?: Date }
  | { type: "ended"; reason: CallEndReason; at?: Date }
  | { type: "cancelled"; at?: Date }
  | { type: "expired"; at?: Date };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const PURGE_AFTER_MS = 90 * 24 * 60 * 60 * 1000;

async function applyCallEventTx(
  tx: Tx,
  callId: string,
  event: CallStatusEvent,
): Promise<void> {
  const [call] = await tx
    .select()
    .from(calls)
    .where(eq(calls.id, callId))
    .for("update");
  if (!call || call.deletedAt) return;

  const at = event.at ?? new Date();

  if (event.type === "started") {
    if (call.status !== "open") return;
    await tx
      .update(calls)
      .set({
        status: "live",
        startedAt: call.startedAt ?? at,
        updatedAt: at,
      })
      .where(eq(calls.id, callId));
    log("call.started", { call_id: callId });
    return;
  }

  // Both met but left with nothing recorded: the same link works again.
  if (event.type === "reopened") {
    if (call.status !== "live" || call.recordingStatus !== "none") return;
    await tx
      .update(calls)
      .set({ status: "open", startedAt: null, updatedAt: at })
      .where(eq(calls.id, callId));
    log("call.reopened", { call_id: callId });
    return;
  }

  if (event.type === "cancelled") {
    if (call.status !== "open") return;
    await tx
      .update(calls)
      .set({ status: "cancelled", updatedAt: at })
      .where(eq(calls.id, callId));
    log("call.cancelled", { call_id: callId });
    return;
  }

  if (event.type === "expired") {
    if (call.status !== "open") return;
    await tx
      .update(calls)
      .set({ status: "expired", updatedAt: at })
      .where(eq(calls.id, callId));
    log("call.expired", { call_id: callId });
    return;
  }

  if (call.status !== "open" && call.status !== "live") return;
  await tx
    .update(calls)
    .set({
      status: "ended",
      endedAt: call.endedAt ?? at,
      endReason: call.endReason ?? event.reason,
      purgeAfter: call.purgeAfter ?? new Date(at.getTime() + PURGE_AFTER_MS),
      updatedAt: at,
    })
    .where(eq(calls.id, callId));
  log("call.ended", { call_id: callId, error_code: event.reason });
}

export async function applyCallEvent(
  callId: string,
  event: CallStatusEvent,
  tx?: Tx,
): Promise<void> {
  if (tx) {
    await applyCallEventTx(tx, callId, event);
    return;
  }
  await db.transaction(async (inner) => {
    await applyCallEventTx(inner, callId, event);
  });
}
