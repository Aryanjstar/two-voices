import { createShare, listShares } from "@/server/calls/share";
import {
  failureResponse,
  readJsonBody,
  requireSameOrigin,
  requireVerifiedRequest,
} from "@/server/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireVerifiedRequest(request);
    const { id } = await context.params;
    const shares = await listShares(user.id, id);
    return Response.json({ shares });
  } catch (error) {
    return failureResponse(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    const user = await requireVerifiedRequest(request);
    const { id } = await context.params;
    const body = (await readJsonBody(request)) as {
      includeVideo?: boolean;
      includeAudio?: boolean;
      includeTranscript?: boolean;
      allowDownload?: boolean;
      days?: number;
    };
    const share = await createShare(user.id, id, body);
    return Response.json({ share });
  } catch (error) {
    return failureResponse(error);
  }
}
