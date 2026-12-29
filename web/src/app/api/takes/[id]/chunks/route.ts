import { confirmChunk } from "@/server/recording/takes";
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
      seq?: number;
      firstFrame?: number;
      frameCount?: number;
      bytes?: number;
      sha256?: string;
      blobPath?: string;
    };
    if (
      !Number.isInteger(body.seq) ||
      !Number.isInteger(body.firstFrame) ||
      !Number.isInteger(body.frameCount) ||
      !Number.isInteger(body.bytes) ||
      typeof body.sha256 !== "string" ||
      typeof body.blobPath !== "string"
    ) {
      throw new CallFailure("VALIDATION", "INVALID_FIELD");
    }
    const result = await confirmChunk(user.id, id, {
      seq: body.seq!,
      firstFrame: body.firstFrame!,
      frameCount: body.frameCount!,
      bytes: body.bytes!,
      sha256: body.sha256,
      blobPath: body.blobPath,
    });
    return Response.json(result);
  } catch (error) {
    return failureResponse(error);
  }
}
