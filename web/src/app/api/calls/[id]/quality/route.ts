import { eq } from "drizzle-orm";
import { getCallFor } from "@/server/calls/service";
import { apiError } from "@/server/api-error";
import { db } from "@/server/db";
import { callParticipants, qualityReports } from "@/server/db/schema";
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
    const people = await db
      .select()
      .from(callParticipants)
      .where(eq(callParticipants.callId, id));
    const reports = [];
    for (const person of people) {
      const [report] = await db
        .select()
        .from(qualityReports)
        .where(eq(qualityReports.participantId, person.id));
      if (report) {
        reports.push({
          ...report,
          displayName: person.displayName,
          seat: person.seat,
        });
      }
    }
    return Response.json({ reports });
  } catch (error) {
    return failureResponse(error);
  }
}
