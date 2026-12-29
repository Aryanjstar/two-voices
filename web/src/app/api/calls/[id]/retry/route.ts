import { eq } from "drizzle-orm";
import { getCallFor } from "@/server/calls/service";
import { apiError } from "@/server/api-error";
import { db } from "@/server/db";
import { calls } from "@/server/db/schema";
import {
  failureResponse,
  requireSameOrigin,
  requireVerifiedRequest,
} from "@/server/http";
import { processCall } from "@/server/recording/process";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    const user = await requireVerifiedRequest(request);
    const { id } = await context.params;
    const call = await getCallFor(user.id, id);
    if (!call) return apiError("NOT_FOUND");
    await db
      .update(calls)
      .set({ recordingStatus: "processing", updatedAt: new Date() })
      .where(eq(calls.id, id));
    await processCall(id);
    const updated = await getCallFor(user.id, id);
    return Response.json({ call: updated });
  } catch (error) {
    return failureResponse(error);
  }
}
