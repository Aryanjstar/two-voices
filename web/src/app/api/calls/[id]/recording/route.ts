import { startRecording } from "@/server/recording/service";
import {
  failureResponse,
  requireSameOrigin,
  requireVerifiedRequest,
} from "@/server/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    const user = await requireVerifiedRequest(request);
    const { id } = await context.params;
    const recordingStatus = await startRecording(user.id, id);
    return Response.json({ recordingStatus });
  } catch (error) {
    return failureResponse(error);
  }
}
