import { and, eq, lte, or, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { jobs } from "@/server/db/schema";
import { uuidv7 } from "@/server/ids";
import { log } from "@/server/log";

const STEPS = [
  "assemble",
  "align",
  "analyse",
  "publish_audio",
  "transcribe",
  "package",
] as const;

export async function queueSteps(callId: string): Promise<void> {
  for (const step of STEPS) {
    const [existing] = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.callId, callId), eq(jobs.step, step)));
    if (existing) continue;
    await db.insert(jobs).values({
      id: uuidv7(),
      callId,
      step,
      status: "queued",
    });
  }
}

export async function claimJob(callId: string, step: string): Promise<boolean> {
  const now = new Date();
  const lease = new Date(now.getTime() + 60_000);
  const updated = await db
    .update(jobs)
    .set({
      status: "running",
      leaseUntil: lease,
      startedAt: now,
      attempts: 1,
    })
    .where(
      and(
        eq(jobs.callId, callId),
        eq(jobs.step, step),
        or(
          eq(jobs.status, "queued"),
          and(
            eq(jobs.status, "running"),
            or(lte(jobs.leaseUntil, now), isNull(jobs.leaseUntil)),
          ),
        ),
      ),
    )
    .returning({ id: jobs.id });
  return updated.length > 0;
}

export async function finishJob(
  callId: string,
  step: string,
  status: "done" | "failed",
  errorCode?: string,
): Promise<void> {
  await db
    .update(jobs)
    .set({
      status,
      finishedAt: new Date(),
      errorCode: errorCode ?? null,
      leaseUntil: null,
    })
    .where(and(eq(jobs.callId, callId), eq(jobs.step, step)));
  log(status === "done" ? "job.done" : "job.failed", {
    call_id: callId,
    error_code: errorCode,
  });
}

export async function jobProgress(callId: string) {
  return db.select().from(jobs).where(eq(jobs.callId, callId));
}
