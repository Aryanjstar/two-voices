import { eq } from "drizzle-orm";
import { agreedToRecord } from "@/server/calls/consent";
import { getCallFor } from "@/server/calls/service";
import { apiError } from "@/server/api-error";
import { db } from "@/server/db";
import { qualityReports } from "@/server/db/schema";
import { failureResponse, requireVerifiedRequest } from "@/server/http";
import { jobProgress } from "@/server/jobs/run";
import { takeProgress } from "@/server/recording/takes";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireVerifiedRequest(request);
    const { id } = await context.params;
    const call = await getCallFor(user.id, id);
    if (!call) return apiError("NOT_FOUND");
    const agreed =
      call.recordingStatus === "none" ? await agreedToRecord(id) : null;
    const [takes, jobs, quality] = await Promise.all([
      takeProgress(id),
      jobProgress(id),
      db
        .select()
        .from(qualityReports)
        .where(eq(qualityReports.participantId, call.participantId)),
    ]);
    return Response.json({
      status: call.status,
      recordingStatus: call.recordingStatus,
      agreed: agreed && {
        me: agreed.includes(call.participantId),
        other: agreed.some((person) => person !== call.participantId),
      },
      purgeAfter: call.purgeAfter,
      takes,
      jobs: jobs.map((job) => ({ step: job.step, status: job.status })),
      quality,
    });
  } catch (error) {
    return failureResponse(error);
  }
}
