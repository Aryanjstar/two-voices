import { revokeShare } from "@/server/calls/share";
import {
  failureResponse,
  requireSameOrigin,
  requireVerifiedRequest,
} from "@/server/http";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    const user = await requireVerifiedRequest(request);
    const { id } = await context.params;
    await revokeShare(user.id, id);
    return Response.json({ ok: true });
  } catch (error) {
    return failureResponse(error);
  }
}
