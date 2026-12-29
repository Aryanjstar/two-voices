import { endCallForBoth } from "@/server/calls/room";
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
    const call = await endCallForBoth(user.id, id);
    return Response.json({ call });
  } catch (error) {
    return failureResponse(error);
  }
}
