import { and, eq } from "drizzle-orm";
import { getCallFor } from "@/server/calls/service";
import { CallFailure } from "@/server/calls/errors";
import { db } from "@/server/db";
import {
  callParticipants,
  captureChunks,
  captureTakes,
} from "@/server/db/schema";
import { uuidv7 } from "@/server/ids";
import { log } from "@/server/log";
import { createOnlyUrl } from "@/server/storage/sas";

async function takeFor(userId: string, takeId: string) {
  const [take] = await db
    .select()
    .from(captureTakes)
    .where(eq(captureTakes.id, takeId));
  if (!take) throw new CallFailure("NOT_FOUND");
  const [person] = await db
    .select()
    .from(callParticipants)
    .where(eq(callParticipants.id, take.participantId));
  if (!person || person.userId !== userId) throw new CallFailure("NOT_FOUND");
  const call = await getCallFor(userId, person.callId);
  if (!call) throw new CallFailure("NOT_FOUND");
  return { take, person, call };
}

export async function openTake(userId: string, callId: string) {
  const call = await getCallFor(userId, callId);
  if (!call) throw new CallFailure("NOT_FOUND");
  const [person] = await db
    .select()
    .from(callParticipants)
    .where(
      and(
        eq(callParticipants.callId, callId),
        eq(callParticipants.userId, userId),
      ),
    );
  if (!person) throw new CallFailure("NOT_FOUND");
  const existing = await db
    .select()
    .from(captureTakes)
    .where(eq(captureTakes.participantId, person.id));
  const open = existing.find((row) => row.status === "open");
  if (open) return { takeId: open.id };
  const takeId = uuidv7();
  await db.insert(captureTakes).values({
    id: takeId,
    participantId: person.id,
    takeNo: existing.length + 1,
    sampleRate: 48_000,
    sampleFormat: "s24le",
    status: "open",
  });
  log("take.open", { call_id: callId, participant_id: person.id });
  return { takeId };
}

export async function uploadUrls(
  userId: string,
  takeId: string,
  seqs: number[],
) {
  const { take, person } = await takeFor(userId, takeId);
  if (take.status !== "open") {
    throw new CallFailure("CONFLICT", "UPLOAD_CLOSED");
  }
  const urls = [];
  for (const seq of seqs.slice(0, 20)) {
    const blobPath = `${person.userId}/${take.id}/${seq}`;
    urls.push({
      seq,
      blobPath,
      url: await createOnlyUrl(blobPath),
    });
  }
  return { urls };
}

export async function confirmChunk(
  userId: string,
  takeId: string,
  body: {
    seq: number;
    firstFrame: number;
    frameCount: number;
    bytes: number;
    sha256: string;
    blobPath: string;
  },
) {
  const { take } = await takeFor(userId, takeId);
  const [existing] = await db
    .select()
    .from(captureChunks)
    .where(
      and(eq(captureChunks.takeId, takeId), eq(captureChunks.seq, body.seq)),
    );
  if (existing) {
    if (existing.sha256 !== body.sha256) {
      throw new CallFailure("CONFLICT", "CHUNK_MISMATCH");
    }
    return { ok: true };
  }
  if (take.status !== "open") {
    throw new CallFailure("CONFLICT", "UPLOAD_CLOSED");
  }
  await db.insert(captureChunks).values({
    takeId,
    seq: body.seq,
    firstFrame: body.firstFrame,
    frameCount: body.frameCount,
    bytes: body.bytes,
    sha256: body.sha256,
    blobPath: body.blobPath,
    confirmedAt: new Date(),
  });
  return { ok: true };
}

export async function closeTake(
  userId: string,
  takeId: string,
  chunkCount: number,
  frameCount: number,
) {
  const { take, person } = await takeFor(userId, takeId);
  if (take.status === "complete") return { status: take.status };
  const chunks = await db
    .select()
    .from(captureChunks)
    .where(eq(captureChunks.takeId, takeId));
  const complete =
    chunkCount > 0 &&
    chunks.length === chunkCount &&
    chunks.every((chunk, index) => chunk.seq === index);
  await db
    .update(captureTakes)
    .set({
      finalChunkCount: chunkCount,
      finalFrameCount: frameCount,
      status: complete ? "complete" : "closed",
    })
    .where(eq(captureTakes.id, takeId));
  log("take.close", { call_id: person.callId, participant_id: person.id });
  return { status: complete ? "complete" : "closed" };
}

export async function takeProgress(callId: string) {
  const people = await db
    .select()
    .from(callParticipants)
    .where(eq(callParticipants.callId, callId));
  const takes = [];
  for (const person of people) {
    const rows = await db
      .select()
      .from(captureTakes)
      .where(eq(captureTakes.participantId, person.id));
    const latest = rows.sort((a, b) => b.takeNo - a.takeNo)[0];
    if (!latest) {
      takes.push({
        participantId: person.id,
        displayName: person.displayName,
        confirmed: 0,
        total: 0,
        status: "none",
      });
      continue;
    }
    const chunks = await db
      .select()
      .from(captureChunks)
      .where(eq(captureChunks.takeId, latest.id));
    takes.push({
      participantId: person.id,
      displayName: person.displayName,
      confirmed: chunks.length,
      total: latest.finalChunkCount ?? chunks.length,
      status: latest.status,
    });
  }
  return takes;
}
