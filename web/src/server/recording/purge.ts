import { and, eq, isNotNull, isNull, lte } from "drizzle-orm";
import { db } from "@/server/db";
import {
  callParticipants,
  calls,
  captureChunks,
  captureTakes,
  mediaFiles,
  serverRecordings,
} from "@/server/db/schema";
import { log } from "@/server/log";
import { deleteBlob, deleteCaptureBlob } from "@/server/storage/blob";

export async function purgeDueCalls(now = new Date()): Promise<void> {
  const due = await db
    .select()
    .from(calls)
    .where(
      and(
        isNotNull(calls.purgeAfter),
        lte(calls.purgeAfter, now),
        isNull(calls.purgedAt),
      ),
    );
  for (const call of due) {
    try {
      const files = await db
        .select()
        .from(mediaFiles)
        .where(eq(mediaFiles.callId, call.id));
      for (const file of files) {
        await deleteBlob(file.blobPath);
      }
      const recordings = await db
        .select()
        .from(serverRecordings)
        .where(eq(serverRecordings.callId, call.id));
      for (const recording of recordings) {
        await deleteBlob(recording.blobPath);
      }
      const people = await db
        .select()
        .from(callParticipants)
        .where(eq(callParticipants.callId, call.id));
      for (const person of people) {
        const takes = await db
          .select()
          .from(captureTakes)
          .where(eq(captureTakes.participantId, person.id));
        for (const take of takes) {
          const chunks = await db
            .select()
            .from(captureChunks)
            .where(eq(captureChunks.takeId, take.id));
          for (const chunk of chunks) {
            await deleteCaptureBlob(chunk.blobPath);
          }
        }
        await db
          .update(callParticipants)
          .set({ displayName: "Removed" })
          .where(eq(callParticipants.id, person.id));
      }
      await db
        .update(calls)
        .set({
          title: "Deleted conversation",
          topic: null,
          purgedAt: now,
          updatedAt: now,
        })
        .where(eq(calls.id, call.id));
      log("call.purged", { call_id: call.id });
    } catch (error) {
      log("call.purge_failed", {
        call_id: call.id,
        error_code: error instanceof Error ? error.name : "error",
      });
    }
  }
}

export async function alertStuck(now = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - 15 * 60 * 1000);
  const stuck = await db
    .select({ id: calls.id, recordingStatus: calls.recordingStatus })
    .from(calls)
    .where(lte(calls.updatedAt, cutoff));
  for (const call of stuck) {
    if (
      call.recordingStatus === "starting" ||
      call.recordingStatus === "processing" ||
      call.recordingStatus === "uploading"
    ) {
      log("alert.stuck", {
        call_id: call.id,
        error_code: call.recordingStatus,
      });
    }
  }
}
