import { recordPresence } from "@/server/calls/consent";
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
    const presence = await recordPresence(user.id, id);
    return Response.json(presence);
  } catch (error) {
    return failureResponse(error);
  }
}
