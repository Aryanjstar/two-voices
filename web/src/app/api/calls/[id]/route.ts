import { getCallFor } from "@/server/calls/service";
import { deleteCall } from "@/server/calls/share";
import { apiError } from "@/server/api-error";
import {
  failureResponse,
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
    const call = await getCallFor(user.id, id);
    if (!call) return apiError("NOT_FOUND");
    return Response.json({ call });
  } catch (error) {
    return failureResponse(error);
  }
}

export async function DELETE(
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
