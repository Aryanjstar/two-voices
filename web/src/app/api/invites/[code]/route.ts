import { apiError } from "@/server/api-error";
import { getInvite, limitInviteLookup } from "@/server/calls/service";
import { failureResponse } from "@/server/http";

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  try {
    const forwarded = request.headers.get("x-forwarded-for");
    const address = forwarded?.split(",").at(-1)?.trim() || "local";
    await limitInviteLookup(address);
    const { code } = await context.params;
    const invite = await getInvite(code);
    if (!invite) {
      return apiError("NOT_FOUND", undefined, "We can't find this conversation.");
    }
    return Response.json({ invite });
  } catch (error) {
    return failureResponse(error);
  }
}
