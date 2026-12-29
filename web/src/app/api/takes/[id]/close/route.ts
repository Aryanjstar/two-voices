import { closeTake } from "@/server/recording/takes";
import { CallFailure } from "@/server/calls/errors";
import {
  failureResponse,
  readJsonBody,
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
    const body = (await readJsonBody(request)) as {
      chunkCount?: number;
      frameCount?: number;
    };
    if (!Number.isInteger(body.chunkCount) || !Number.isInteger(body.frameCount)) {
      throw new CallFailure("VALIDATION", "INVALID_FIELD");
    }
    const result = await closeTake(
      user.id,
      id,
      body.chunkCount!,
      body.frameCount!,
    );
    return Response.json(result);
  } catch (error) {
    return failureResponse(error);
  }
}
