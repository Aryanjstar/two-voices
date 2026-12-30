import { resolveShare, sharedFileAllowed } from "@/server/calls/share";
import { db } from "@/server/db";
import {
  callParticipants,
  mediaFiles,
  transcriptTurns,
  transcripts,
} from "@/server/db/schema";
import { and, asc, eq } from "drizzle-orm";
import { downloadName } from "@/server/recording/pack";
import { blobReadUrl } from "@/server/storage/blob";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const row = await resolveShare(token);
  if (!row) {
    return Response.json(
      { error: { message: "This link isn't available. Ask the person who sent it for a new one." } },
      { status: 404 },
    );
  }
  const { includeTranscript, allowDownload } = row.share;
  const people = await db
    .select({ seat: callParticipants.seat, name: callParticipants.displayName })
    .from(callParticipants)
    .where(eq(callParticipants.callId, row.call.id));
  const names = {
    title: row.call.title,
    seat: "a",
    hostName: people.find((person) => person.seat === "a")?.name ?? "Host",
    partnerName: people.find((person) => person.seat === "b")?.name ?? null,
  };
  const files = await db
    .select()
    .from(mediaFiles)
    .where(and(eq(mediaFiles.callId, row.call.id), eq(mediaFiles.isCurrent, true)));
  const visible = files.filter((file) => sharedFileAllowed(row.share, file.kind));
  const withUrls = await Promise.all(
    visible.map(async (file) => ({
      id: file.id,
      kind: file.kind,
      name: downloadName(names, file),
      url: await blobReadUrl(file.blobPath, 120, downloadName(names, file)),
    })),
  );
  let turns: unknown[] = [];
  if (includeTranscript) {
    const [transcript] = await db
      .select()
      .from(transcripts)
      .where(and(eq(transcripts.callId, row.call.id), eq(transcripts.isCurrent, true)));
    if (transcript) {
      turns = await db
        .select({
          idx: transcriptTurns.idx,
          startMs: transcriptTurns.startMs,
          text: transcriptTurns.text,
          displayName: callParticipants.displayName,
          seat: callParticipants.seat,
        })
        .from(transcriptTurns)
        .innerJoin(
          callParticipants,
          eq(callParticipants.id, transcriptTurns.participantId),
        )
        .where(eq(transcriptTurns.transcriptId, transcript.id))
        .orderBy(asc(transcriptTurns.idx));
    }
  }
  return Response.json({
    title: row.call.title,
    language: row.call.language,
    allowDownload,
    files: withUrls,
    turns,
  });
}
