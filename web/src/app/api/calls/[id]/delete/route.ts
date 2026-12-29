import { deleteCall } from "@/server/calls/share";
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
    await deleteCall(user.id, id);
    return Response.json({ ok: true });
  } catch (error) {
    return failureResponse(error);
  }
}
