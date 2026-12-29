import { resolveShare } from "@/server/calls/share";
import { db } from "@/server/db";
import {
  callParticipants,
  mediaFiles,
  transcriptTurns,
  transcripts,
} from "@/server/db/schema";
import { and, eq } from "drizzle-orm";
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
  const files = row.share.includeAudio || row.share.includeVideo
    ? await db
        .select()
        .from(mediaFiles)
        .where(and(eq(mediaFiles.callId, row.call.id), eq(mediaFiles.isCurrent, true)))
    : [];
  const visible = files.filter((file) => {
    if (file.kind === "video") return row.share.includeVideo;
    return row.share.includeAudio;
  });
  const withUrls = await Promise.all(
    visible.map(async (file) => ({
      id: file.id,
      kind: file.kind,
      url: await blobReadUrl(file.blobPath, 120),
    })),
  );
  let turns: unknown[] = [];
  if (row.share.includeTranscript) {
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
        .where(eq(transcriptTurns.transcriptId, transcript.id));
    }
  }
  return Response.json({
    title: row.call.title,
    language: row.call.language,
    allowDownload: row.share.allowDownload,
    files: withUrls,
    turns,
  });
}
