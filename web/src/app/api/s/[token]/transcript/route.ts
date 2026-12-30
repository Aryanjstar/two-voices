import { and, asc, eq } from "drizzle-orm";
import { resolveShare } from "@/server/calls/share";
import { db } from "@/server/db";
import { callParticipants, transcriptTurns, transcripts } from "@/server/db/schema";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const row = await resolveShare(token);
  if (!row || !row.share.includeTranscript) {
    return Response.json(
      { error: { message: "This link isn't available. Ask the person who sent it for a new one." } },
      { status: 404 },
    );
  }
  const [transcript] = await db
    .select()
    .from(transcripts)
    .where(and(eq(transcripts.callId, row.call.id), eq(transcripts.isCurrent, true)));
  if (!transcript) return Response.json({ turns: [] });
  const turns = await db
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
  return Response.json({ turns });
}
