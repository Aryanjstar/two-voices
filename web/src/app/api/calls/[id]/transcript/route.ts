import { and, eq } from "drizzle-orm";
import { getCallFor } from "@/server/calls/service";
import { apiError } from "@/server/api-error";
import { db } from "@/server/db";
import { callParticipants, transcriptTurns, transcripts } from "@/server/db/schema";
import { failureResponse, requireVerifiedRequest } from "@/server/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireVerifiedRequest(request);
    const { id } = await context.params;
    const call = await getCallFor(user.id, id);
    if (!call) return apiError("NOT_FOUND");
    const [transcript] = await db
      .select()
      .from(transcripts)
      .where(and(eq(transcripts.callId, id), eq(transcripts.isCurrent, true)));
    if (!transcript) return Response.json({ transcript: null, turns: [] });
    const turns = await db
      .select({
        idx: transcriptTurns.idx,
        participantId: transcriptTurns.participantId,
        startMs: transcriptTurns.startMs,
        endMs: transcriptTurns.endMs,
        text: transcriptTurns.text,
        overlaps: transcriptTurns.overlaps,
        displayName: callParticipants.displayName,
        seat: callParticipants.seat,
      })
      .from(transcriptTurns)
      .innerJoin(
        callParticipants,
        eq(callParticipants.id, transcriptTurns.participantId),
      )
      .where(eq(transcriptTurns.transcriptId, transcript.id));
    turns.sort((a, b) => a.idx - b.idx);
    return Response.json({ transcript, turns });
  } catch (error) {
    return failureResponse(error);
  }
}
