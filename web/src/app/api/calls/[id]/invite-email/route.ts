import { emailInvite } from "@/server/calls/invite-email";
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
    await emailInvite(user.id, id, await readJsonBody(request));
    return Response.json({ sent: true });
  } catch (error) {
    return failureResponse(error);
  }
}
