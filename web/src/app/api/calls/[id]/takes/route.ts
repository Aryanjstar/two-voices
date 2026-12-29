import { openTake } from "@/server/recording/takes";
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
    const take = await openTake(user.id, id);
    return Response.json(take);
  } catch (error) {
    return failureResponse(error);
  }
}
