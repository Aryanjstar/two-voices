import { getCallFor } from "@/server/calls/service";
import { apiError } from "@/server/api-error";
import { failureResponse, requireVerifiedRequest } from "@/server/http";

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
