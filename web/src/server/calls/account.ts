import { eq, inArray } from "drizzle-orm";
import { db } from "@/server/db";
import {
  callEvents,
  callParticipants,
  calls,
  captureChunks,
  captureTakes,
  consents,
  jobs,
  mediaFiles,
  qualityReports,
  serverRecordings,
  shareLinks,
  transcriptTurns,
  transcripts,
  users,
} from "@/server/db/schema";

export async function removeAccount(userId: string): Promise<void> {
  const hosted = await db
    .select({ id: calls.id })
    .from(calls)
    .where(eq(calls.hostUserId, userId));
  const seated = await db
    .select({ callId: callParticipants.callId })
    .from(callParticipants)
    .where(eq(callParticipants.userId, userId));
  const callIds = [
    ...new Set([
      ...hosted.map((row) => row.id),
      ...seated.map((row) => row.callId),
    ]),
  ];

  if (callIds.length > 0) {
    const people = await db
      .select({ id: callParticipants.id })
      .from(callParticipants)
      .where(inArray(callParticipants.callId, callIds));
    const participantIds = people.map((row) => row.id);
    const transcriptRows = await db
      .select({ id: transcripts.id })
      .from(transcripts)
      .where(inArray(transcripts.callId, callIds));
    const transcriptIds = transcriptRows.map((row) => row.id);
    const takes =
      participantIds.length > 0
        ? await db
            .select({ id: captureTakes.id })
            .from(captureTakes)
            .where(inArray(captureTakes.participantId, participantIds))
        : [];
    const takeIds = takes.map((row) => row.id);

    if (transcriptIds.length > 0) {
      await db
        .delete(transcriptTurns)
        .where(inArray(transcriptTurns.transcriptId, transcriptIds));
    }
    if (takeIds.length > 0) {
      await db.delete(captureChunks).where(inArray(captureChunks.takeId, takeIds));
      await db.delete(captureTakes).where(inArray(captureTakes.id, takeIds));
    }
    if (participantIds.length > 0) {
      await db
        .delete(qualityReports)
        .where(inArray(qualityReports.participantId, participantIds));
      await db.delete(consents).where(inArray(consents.participantId, participantIds));
    }
    await db.delete(jobs).where(inArray(jobs.callId, callIds));
    await db.delete(shareLinks).where(inArray(shareLinks.callId, callIds));
    await db.delete(transcripts).where(inArray(transcripts.callId, callIds));
    await db.delete(mediaFiles).where(inArray(mediaFiles.callId, callIds));
    await db
      .delete(serverRecordings)
      .where(inArray(serverRecordings.callId, callIds));
    await db.delete(callEvents).where(inArray(callEvents.callId, callIds));
    await db
      .delete(callParticipants)
      .where(inArray(callParticipants.callId, callIds));
    await db.delete(calls).where(inArray(calls.id, callIds));
  }

  await db.delete(users).where(eq(users.id, userId));
}
