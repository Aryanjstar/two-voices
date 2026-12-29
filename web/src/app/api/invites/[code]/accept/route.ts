import { acceptInvite } from "@/server/calls/service";
import {
  failureResponse,
  requireSameOrigin,
  requireVerifiedRequest,
} from "@/server/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    requireSameOrigin(request);
    const user = await requireVerifiedRequest(request);
    const { code } = await context.params;
    const accepted = await acceptInvite(user.id, code);
    return Response.json({ call: accepted.call });
  } catch (error) {
    return failureResponse(error);
  }
}
